import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { api } from "@/lib/api";
import { PostCard, type Post } from "../PostCard";
import { Avatar, Empty, ErrorNote, T, useColors } from "../ui";

type Live = { id: string; title: string; followed: boolean; host: { handle: string; displayName: string; avatarUrl: string | null } };
type Feed = { posts: Post[]; next: { before?: string; page?: number } | null; live?: Live[] };

/**
 * Home > For You (everyone's posts, ranked) and Home > Following (people you follow, newest first).
 * Sellers who are live right now sit in a row of red rings across the top.
 */
export function FeedPage({ tab, listRef }: { tab: "foryou" | "following"; listRef?: (l: FlatList | null) => void }) {
  const c = useColors();
  const [posts, setPosts] = useState<Post[]>([]);
  const [live, setLive] = useState<Live[]>([]);
  const [next, setNext] = useState<Feed["next"]>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<any>(null);
  const req = useRef(0);

  const load = useCallback(
    async (more?: Feed["next"]) => {
      const n = ++req.current;
      setLoading(true);
      try {
        const qs = new URLSearchParams({ tab, ...(more?.before ? { before: more.before } : {}), ...(more?.page ? { page: String(more.page) } : {}) }).toString();
        const r = await api<Feed>(`/feed?${qs}`);
        if (n !== req.current) return;
        setPosts((cur) => (more ? [...cur, ...r.posts.filter((p) => !cur.some((x) => x.id === p.id))] : r.posts));
        if (r.live) setLive(r.live);
        setNext(r.next);
        setErr(null);
      } catch (e) {
        if (n === req.current) setErr(e);
      } finally {
        if (n === req.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [tab],
  );
  useEffect(() => {
    load();
  }, [load]);
  // Back from posting or a thread: show the latest without jumping.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) return void (first.current = false);
      load();
    }, [load]),
  );

  const header = (
    <View>
      {live.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 12, gap: 14 }} style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
          {live.map((l) => (
            <Pressable key={l.id} onPress={() => router.push(`/live/${l.id}`)} accessibilityLabel={`${l.host.displayName} is live: ${l.title}`} style={{ alignItems: "center", width: 70, gap: 6 }}>
              <View style={{ borderRadius: 999, borderWidth: 2.5, borderColor: c.live, padding: 2.5 }}>
                <Avatar uri={l.host.avatarUrl} name={l.host.displayName} size={56} />
                <View style={{ position: "absolute", bottom: -7, alignSelf: "center", backgroundColor: c.live, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 2, borderColor: c.paper }}>
                  <T size={9} weight="800" color="#fff">LIVE</T>
                </View>
              </View>
              <T size={12} weight={l.followed ? "700" : "500"} color={l.followed ? c.ink : c.muted} lines={1}>{l.host.displayName}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <ErrorNote error={err} />
    </View>
  );

  return (
    <FlatList
      ref={listRef}
      data={posts}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => <PostCard post={item} onDeleted={(id) => setPosts((x) => x.filter((p) => p.id !== id))} />}
      onEndReached={() => next && !loading && load(next)}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl tintColor={c.muted} refreshing={refreshing} onRefresh={() => (setRefreshing(true), load())} />}
      contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator color={c.brand} style={{ marginTop: 40 }} />
        ) : tab === "following" ? (
          <View style={{ padding: 16, gap: 14 }}>
            <Empty title="Nothing here yet">Follow sellers and wholesalers to see their drops, deals and live shows here.</Empty>
            <Pressable onPress={() => router.push("/people")} style={{ alignSelf: "center", backgroundColor: c.ink, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 11 }}>
              <T size={15} weight="800" color={c.paper}>Find people to follow</T>
            </Pressable>
          </View>
        ) : (
          <View style={{ padding: 16 }}>
            <Empty title="Be the first to post">Share a new drop, a pallet you just picked up, or when your next show starts. Tap + below.</Empty>
          </View>
        )
      }
      ListFooterComponent={loading && posts.length > 0 ? <ActivityIndicator color={c.brand} style={{ marginVertical: 16 }} /> : undefined}
    />
  );
}
