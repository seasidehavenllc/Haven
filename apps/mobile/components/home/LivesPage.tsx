import { router } from "expo-router";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, useWindowDimensions, View } from "react-native";
import { useApi } from "@/lib/hooks";
import { Avatar, Empty, ErrorNote, Icon, T, useColors } from "../ui";
import { compact } from "./follow";

type Stream = {
  id: string;
  title: string;
  status: "LIVE" | "PAUSED" | "SCHEDULED";
  scheduledFor: string | null;
  viewers?: number;
  seller: { businessName: string; storefront: { name: string; logoUrl: string | null } | null; user: { handle: string; displayName: string; avatarUrl: string | null } };
  products: { product: { media: { url: string }[] } }[];
  _count?: { products: number };
};

const cover = (s: Stream) => s.products[0]?.product.media[0]?.url ?? null;
const when = (iso: string | null) => {
  if (!iso) return "Soon";
  const d = new Date(iso);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return days === 0 ? `Today ${time}` : days === 1 ? `Tomorrow ${time}` : `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} ${time}`;
};

/**
 * Home > Lives: shows that are live right now as a two-up grid of tall cards (cover, LIVE, viewers, host),
 * then upcoming shows by start time. Watch all opens the full-screen swipe feed.
 */
export function LivesPage() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const streams = useApi<Stream[]>("/streams");
  const all = streams.data ?? [];
  const live = all.filter((s) => s.status !== "SCHEDULED");
  const upcoming = all.filter((s) => s.status === "SCHEDULED");
  const tile = (width - 16 * 2 - 10) / 2;

  const header = (
    <View style={{ gap: 12, paddingTop: 14 }}>
      <ErrorNote error={streams.error} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.live }} />
          <T size={19} weight="800">Live now</T>
        </View>
        {live.length > 0 && (
          <Pressable onPress={() => router.push("/live")} hitSlop={8} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: c.live }}>
            <Icon name="play" size={14} color="#fff" />
            <T size={13} weight="800" color="#fff">Watch all</T>
          </Pressable>
        )}
      </View>
      {!live.length && !streams.loading && <Empty title="Nobody's live right now">Follow sellers to get a notification the moment their show starts.</Empty>}
    </View>
  );

  const footer = (
    <View style={{ gap: 10, paddingTop: 22, paddingBottom: 40 }}>
      {upcoming.length > 0 && <T size={19} weight="800">Upcoming shows</T>}
      {upcoming.map((s) => (
        <Pressable key={s.id} onPress={() => router.push(`/live/${s.id}`)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", gap: 12, padding: 10, borderRadius: 16, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.85 : 1 })}>
          {cover(s) ? (
            <Image source={{ uri: cover(s)! }} style={{ width: 64, height: 80, borderRadius: 10, backgroundColor: c.line }} />
          ) : (
            <View style={{ width: 64, height: 80, borderRadius: 10, backgroundColor: c.line, alignItems: "center", justifyContent: "center" }}>
              <Icon name="calendar-outline" size={24} color={c.muted} />
            </View>
          )}
          <View style={{ flex: 1, gap: 4, justifyContent: "center" }}>
            <T size={12} weight="800" color={c.brandLight}>{when(s.scheduledFor).toUpperCase()}</T>
            <T size={15} weight="700" lines={2}>{s.title}</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Avatar uri={s.seller.user.avatarUrl} name={s.seller.user.displayName} size={18} />
              <T size={13} color={c.muted} lines={1}>{s.seller.storefront?.name ?? s.seller.businessName}</T>
            </View>
          </View>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      ))}
    </View>
  );

  return (
    <FlatList
      data={live}
      keyExtractor={(s) => s.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 10 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
      refreshControl={<RefreshControl tintColor={c.muted} refreshing={streams.loading && !!streams.data} onRefresh={streams.reload} />}
      ListHeaderComponent={header}
      ListFooterComponent={streams.loading && !streams.data ? <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} /> : footer}
      renderItem={({ item: s }) => (
        <Pressable onPress={() => router.push(`/live/${s.id}`)} accessibilityRole="button" accessibilityLabel={`${s.seller.user.displayName} is live: ${s.title}`} style={({ pressed }) => ({ width: tile, height: tile * 1.55, borderRadius: 16, overflow: "hidden", backgroundColor: c.card, opacity: pressed ? 0.9 : 1 })}>
          {cover(s) ? <Image source={{ uri: cover(s)! }} style={{ position: "absolute", width: "100%", height: "100%" }} /> : <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}><Icon name="radio" size={40} color={c.line} /></View>}
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "55%", backgroundColor: "rgba(0,0,0,0.45)" }} />
          <View style={{ flexDirection: "row", gap: 6, padding: 8 }}>
            <View style={{ backgroundColor: c.live, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
              <T size={11} weight="800" color="#fff">{s.status === "PAUSED" ? "PAUSED" : "LIVE"}</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Icon name="eye" size={11} color="#fff" />
              <T size={11} weight="700" color="#fff">{compact(s.viewers ?? 0)}</T>
            </View>
          </View>
          <View style={{ position: "absolute", left: 8, right: 8, bottom: 8, gap: 4 }}>
            <T size={14} weight="800" color="#fff" lines={2}>{s.title}</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Avatar uri={s.seller.user.avatarUrl} name={s.seller.user.displayName} size={20} />
              <T size={12} weight="600" color="#fff" lines={1} style={{ flex: 1 }}>{s.seller.storefront?.name ?? s.seller.businessName}</T>
            </View>
          </View>
        </Pressable>
      )}
    />
  );
}
