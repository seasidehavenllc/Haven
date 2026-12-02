import { router } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { SellerBadge } from "../PostCard";
import { Avatar, Empty, ErrorNote, Icon, T, useColors } from "../ui";
import { compact } from "./follow";
import { useStores } from "./StoresPage";

/**
 * Home > Sellers: the people behind the stores, most-followed first. Live sellers get a red ring (tap it to
 * watch); the row opens their profile, and Follow works right from the list.
 */
export function SellersPage() {
  const c = useColors();
  const list = useStores("popular");
  return (
    <FlatList
      data={list.stores}
      keyExtractor={(s) => s.sellerId}
      contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
      refreshControl={<RefreshControl tintColor={c.muted} refreshing={list.loading && list.stores.length > 0} onRefresh={list.reload} />}
      onEndReached={list.more}
      onEndReachedThreshold={0.6}
      ListHeaderComponent={
        <View>
          <Pressable onPress={() => router.push("/search")} style={{ flexDirection: "row", alignItems: "center", gap: 10, margin: 16, marginBottom: 6, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
            <Icon name="search" size={18} color={c.muted} />
            <T size={15} color={c.muted}>Search sellers and shops</T>
          </Pressable>
          <ErrorNote error={list.err} />
        </View>
      }
      ListEmptyComponent={list.loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} /> : <View style={{ padding: 16 }}><Empty title="No sellers yet">Approved sellers show up here.</Empty></View>}
      renderItem={({ item: s }) => (
        <Pressable onPress={() => router.push(`/u/${s.owner.handle}`)} accessibilityRole="button" accessibilityLabel={`Open ${s.owner.displayName}'s profile`} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.card : "transparent" })}>
          <Pressable disabled={!s.liveStreamId} onPress={() => router.push(`/live/${s.liveStreamId}`)} accessibilityLabel={s.liveStreamId ? `${s.owner.displayName} is live. Watch` : undefined}>
            <View style={{ borderRadius: 999, borderWidth: 2.5, borderColor: s.liveStreamId ? c.live : "transparent", padding: 2 }}>
              <Avatar uri={s.owner.avatarUrl} name={s.owner.displayName} size={52} />
            </View>
            {s.liveStreamId && (
              <View style={{ position: "absolute", bottom: -4, alignSelf: "center", backgroundColor: c.live, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 2, borderColor: c.paper }}>
                <T size={9} weight="800" color="#fff">LIVE</T>
              </View>
            )}
          </Pressable>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <T size={15} weight="800" lines={1} style={{ flexShrink: 1 }}>{s.owner.displayName}</T>
              <SellerBadge size={13} />
            </View>
            <T size={13} color={c.muted} lines={1}>@{s.owner.handle}{s.location ? ` · ${s.location}` : ""}</T>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 2 }}>
              <T size={12} color={c.muted}><T size={12} weight="800">{compact(s.followers)}</T> followers</T>
              <T size={12} color={c.muted}><T size={12} weight="800">{compact(s.products)}</T> items</T>
              {s.rating != null && <T size={12} color={c.muted}><T size={12} weight="800">{s.rating.toFixed(1)}</T> ★</T>}
            </View>
          </View>
          {!s.isMe && (
            <Pressable
              onPress={() => list.follow(s)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={s.followedByMe ? `Unfollow ${s.owner.displayName}` : `Follow ${s.owner.displayName}`}
              style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: s.followedByMe ? c.line : c.brand, backgroundColor: s.followedByMe ? "transparent" : c.brand, opacity: pressed ? 0.8 : 1 })}
            >
              <T size={14} weight="800" color="#fff">{s.followedByMe ? "Following" : "Follow"}</T>
            </Pressable>
          )}
        </Pressable>
      )}
    />
  );
}
