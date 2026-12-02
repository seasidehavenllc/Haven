import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, logout } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { compact } from "./PostCard";
import { Avatar, Icon, T, useColors, type IconName } from "./ui";

/**
 * The menu that slides in from the left when you tap your photo on Home: who you are, your follow counts,
 * and everywhere else in the app.
 */
export function SideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useColors();
  const { me } = useMe();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const w = Math.min(320, width * 0.82);
  const x = useRef(new Animated.Value(-w)).current;
  const [shown, setShown] = useState(open);
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(null);

  useEffect(() => {
    if (open) {
      setShown(true);
      Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: true }).start();
      if (me) api<any>(`/users/${me.user.handle}`).then((p) => setCounts({ followers: p.followerCount, following: p.followingCount })).catch(() => {});
    } else Animated.timing(x, { toValue: -w, duration: 180, useNativeDriver: true }).start(() => setShown(false));
  }, [open]);

  if (!me) return null;
  const u = me.user;
  const go = (path: string) => {
    onClose();
    setTimeout(() => router.push(path as any), 150);
  };
  const dim = x.interpolate({ inputRange: [-w, 0], outputRange: [0, 0.6] });

  const item = (icon: IconName, label: string, path: string, extra?: string) => (
    <Pressable key={label} onPress={() => go(path)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 18, paddingVertical: 13, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={24} color={c.ink} />
      <T size={20} weight="800">{label}</T>
      {extra && (
        <View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: c.live }}>
          <T size={11} weight="800" color="#fff">{extra}</T>
        </View>
      )}
    </Pressable>
  );

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#000", opacity: dim }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: w, backgroundColor: c.paper, borderRightWidth: 1, borderRightColor: c.line, transform: [{ translateX: x }] }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 20, paddingHorizontal: 22 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
            <Pressable onPress={() => go(`/u/${u.handle}`)} accessibilityLabel="Open your profile">
              <Avatar uri={u.avatarUrl} name={u.displayName} size={48} />
            </Pressable>
            <Pressable onPress={() => go("/notifications")} hitSlop={10} accessibilityLabel="Notifications">
              <Icon name="notifications-outline" size={24} color={c.ink} />
            </Pressable>
          </View>
          <T size={19} weight="800" style={{ marginTop: 10 }} lines={1}>{u.displayName}</T>
          <T size={15} color={c.muted} lines={1}>@{u.handle}</T>
          <View style={{ flexDirection: "row", gap: 16, marginTop: 10 }}>
            <T size={15} onPress={() => go(`/follows/${u.handle}?tab=following`)}>
              <T size={15} weight="800">{counts ? compact(counts.following) : "–"}</T> <T size={15} color={c.muted}>Following</T>
            </T>
            <T size={15} onPress={() => go(`/follows/${u.handle}?tab=followers`)}>
              <T size={15} weight="800">{counts ? compact(counts.followers) : "–"}</T> <T size={15} color={c.muted}>{counts?.followers === 1 ? "Follower" : "Followers"}</T>
            </T>
          </View>

          <View style={{ marginTop: 18 }}>
            {item("person-outline", "Profile", `/u/${u.handle}`)}
            {item("chatbubbles-outline", "Messages", "/messages")}
            {item("people-outline", "Who to follow", "/people")}
            {item("radio-outline", "Live now", "/live")}
            {item("play-circle-outline", "Videos", "/videos")}
            {item("storefront-outline", "Shop", "/shop")}
            {item("hammer-outline", "Auctions", "/auctions")}
            {me.canSell ? item("radio-outline", "Sell & go live", "/sell") : item("rocket-outline", "Become a seller", "/sell", me.sellerApplication ? undefined : "New")}
            {me.canSell && item("cash-outline", "Earnings", "/earnings")}
            {me.canSell && item("wallet-outline", "Payouts", "/payouts")}
            {item("bag-handle-outline", "Orders", "/orders")}
            {item("cart-outline", "Cart", "/cart")}
          </View>

          <View style={{ height: 1, backgroundColor: c.line, marginVertical: 14 }} />
          {u.staffRole && (
            <Pressable onPress={() => go("/admin")} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
              <Icon name="shield-half-outline" size={20} color={c.ink} />
              <T size={16} weight="700">Admin</T>
            </Pressable>
          )}
          <Pressable onPress={() => go("/settings")} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
            <Icon name="settings-outline" size={20} color={c.ink} />
            <T size={16} weight="700">Settings and privacy</T>
          </Pressable>
          <Pressable
            onPress={() => {
              onClose();
              logout();
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}
          >
            <Icon name="log-out-outline" size={20} color={c.ink} />
            <T size={16} weight="700">Log out</T>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
