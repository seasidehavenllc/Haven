import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { Avatar, Empty, ErrorNote, Icon, type IconName, T, useColors } from "../ui";
import { StoreMap } from "./StoreMap";
import { compact, toggleFollow } from "./follow";

export type Store = {
  sellerId: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  owner: { id: string; handle: string; displayName: string; avatarUrl: string | null; bio: string | null };
  location: string | null;
  pin: { lat: number; lng: number } | null;
  rating: number | null;
  reviewCount: number;
  followers: number;
  products: number;
  liveStreamId: string | null;
  followedByMe: boolean;
  isMe: boolean;
};
type Page = { stores: Store[]; total: number; next: number | null };

/** Loads /stores a page at a time, with follow toggling that updates the list in place. */
export function useStores(sort: "default" | "popular", map = false) {
  const { me } = useMe();
  const [stores, setStores] = useState<Store[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const req = useRef(0);
  const load = useCallback(
    async (offset = 0) => {
      const n = ++req.current;
      setLoading(true);
      try {
        const r = await api<Page>(`/stores?sort=${sort}&offset=${offset}&limit=${map ? 60 : 24}${map ? "&map=true" : ""}`);
        if (n !== req.current) return;
        setStores((cur) => (offset ? [...cur, ...r.stores.filter((s) => !cur.some((x) => x.sellerId === s.sellerId))] : r.stores));
        setNext(r.next);
        setErr(null);
      } catch (e) {
        if (n === req.current) setErr(e);
      } finally {
        if (n === req.current) setLoading(false);
      }
    },
    [sort, map],
  );
  useEffect(() => {
    load();
  }, [load]);
  const follow = async (s: Store) => {
    const set = (v: boolean) => setStores((cur) => cur.map((x) => (x.sellerId === s.sellerId ? { ...x, followedByMe: v, followers: Math.max(0, x.followers + (v === x.followedByMe ? 0 : v ? 1 : -1)) } : x)));
    const e = await toggleFollow(!!me, s.owner.id, !s.followedByMe, set);
    if (e) setErr(e);
  };
  return { stores, loading, err, more: () => next != null && !loading && load(next), reload: () => load(), follow };
}

/**
 * Home > Stores: every seller's store as a card (banner, logo, name, city, rating, followers) with Follow,
 * Visit store and Watch live. List view / Map view switch at the bottom; the map pins each store's city.
 */
export function StoresPage({ onMapMode }: { onMapMode?: (on: boolean) => void }) {
  const c = useColors();
  const { me } = useMe();
  const [view, setView] = useState<"list" | "map">("list");
  const list = useStores("default");
  const listRef = useRef<FlatList>(null);
  useEffect(() => onMapMode?.(view === "map"), [view, onMapMode]);

  const myStore = () => (me?.canSell ? router.push(`/u/${me.user.handle}`) : router.push("/sell"));
  const header = (
    <View style={{ gap: 12, paddingTop: 14 }}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pill icon="storefront" title="Browse stores" active onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })} />
        <Pill icon={me?.canSell ? "videocam" : "rocket"} title={me?.canSell ? "Your store" : "Open a store"} onPress={myStore} />
      </View>
      <ErrorNote error={list.err} />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {view === "list" ? (
        <FlatList
          ref={listRef}
          data={list.stores}
          keyExtractor={(s) => s.sellerId}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 16, paddingBottom: 110 }}
          ListHeaderComponent={header}
          refreshControl={<RefreshControl tintColor={c.muted} refreshing={list.loading && list.stores.length > 0} onRefresh={list.reload} />}
          onEndReached={list.more}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={list.loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} /> : <Empty title="No stores yet">Approved sellers' stores show up here.</Empty>}
          renderItem={({ item }) => <StoreCard s={item} onFollow={() => list.follow(item)} />}
        />
      ) : (
        <StoreMap />
      )}

      {/* List view / Map view, floating over the bottom like a segmented control. */}
      <View style={{ position: "absolute", bottom: 18, alignSelf: "center", flexDirection: "row", padding: 4, borderRadius: 999, backgroundColor: "rgba(11,19,28,0.94)", borderWidth: 1, borderColor: c.line, shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 10 }}>
        {(["list", "map"] as const).map((v) => (
          <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999, backgroundColor: view === v ? c.ink : "transparent" }}>
            <Icon name={v === "list" ? "list" : "map-outline"} size={17} color={view === v ? c.paper : c.ink} />
            <T size={14} weight="800" color={view === v ? c.paper : c.ink}>{v === "list" ? "List view" : "Map view"}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Pill({ icon, title, active, onPress }: { icon: IconName; title: string; active?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, borderWidth: 1.5, borderColor: active ? c.brandLight : c.line, backgroundColor: active ? c.brand : c.card, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: active ? "rgba(255,255,255,0.18)" : "rgba(255,77,109,0.18)" }}>
        <Icon name={icon} size={19} color={active ? "#fff" : c.live} />
      </View>
      <T size={15} weight="800" color="#fff" style={{ flex: 1 }}>{title}</T>
    </Pressable>
  );
}

export function StoreCard({ s, onFollow }: { s: Store; onFollow: () => void }) {
  const c = useColors();
  const open = () => router.push(`/u/${s.owner.handle}`);
  return (
    <View style={{ borderRadius: 20, overflow: "hidden", backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Open ${s.name}`}>
        <View style={{ height: 150, backgroundColor: c.brand }}>
          {s.bannerUrl ? (
            <Image source={{ uri: s.bannerUrl }} style={{ width: "100%", height: "100%" }} />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0e3a4a" }}>
              <T size={26} weight="800" color="rgba(255,255,255,0.85)" lines={1} style={{ paddingHorizontal: 20 }}>{s.name}</T>
            </View>
          )}
          {s.liveStreamId && (
            <View style={{ position: "absolute", top: 10, left: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: c.live, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#fff" }} />
              <T size={12} weight="800" color="#fff">LIVE NOW</T>
            </View>
          )}
        </View>
        <View style={{ padding: 14, paddingBottom: 0, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ borderRadius: 999, borderWidth: 2, borderColor: s.liveStreamId ? c.live : c.line, padding: 2 }}>
              {s.logoUrl ? <Image source={{ uri: s.logoUrl }} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.line }} /> : <Avatar uri={s.owner.avatarUrl} name={s.name} size={46} />}
            </View>
            <View style={{ flex: 1 }}>
              <T size={18} weight="800" lines={1}>{s.name}</T>
              <T size={13} color={c.muted} lines={1}>@{s.owner.handle}</T>
            </View>
          </View>
          {!!(s.description || s.owner.bio) && <T size={14} color={c.muted} lines={2}>{s.description || s.owner.bio}</T>}
          <View style={{ height: 1, backgroundColor: c.line, marginTop: 2 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="location" size={15} color={c.brandLight} />
              <T size={14} weight="600" lines={1} style={{ flexShrink: 1 }}>{s.location ?? "Ships nationwide"}</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="star" size={15} color={c.warn} />
              <T size={14} weight="700">{s.rating != null ? `${s.rating.toFixed(1)}` : "New"}</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon name="people" size={15} color={c.muted} />
              <T size={14} weight="700">{compact(s.followers)}</T>
            </View>
          </View>
        </View>
      </Pressable>
      <View style={{ flexDirection: "row", gap: 8, padding: 14 }}>
        {!s.isMe && <Action icon={s.followedByMe ? "checkmark" : "add"} title={s.followedByMe ? "Following" : "Follow"} color={s.followedByMe ? c.line : c.brand} onPress={onFollow} />}
        <Action icon="bag-handle" title={`Shop${s.products ? ` (${s.products})` : ""}`} color={c.ai} onPress={open} />
        {s.liveStreamId && <Action icon="play-circle" title="Watch" color={c.live} onPress={() => router.push(`/live/${s.liveStreamId}`)} />}
      </View>
    </View>
  );
}

function Action({ icon, title, color, onPress }: { icon: IconName; title: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 11, borderRadius: 12, backgroundColor: color, opacity: pressed ? 0.85 : 1 })}>
      <Icon name={icon} size={16} color="#fff" />
      <T size={14} weight="800" color="#fff" lines={1}>{title}</T>
    </Pressable>
  );
}
