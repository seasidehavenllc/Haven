import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { choose } from "@/lib/safety";
import { Bell } from "@/components/Bell";
import { PostCard, type Post } from "@/components/PostCard";
import { SideMenu } from "@/components/SideMenu";
import { Avatar, Empty, ErrorNote, Icon, T, useColors } from "@/components/ui";

type Tab = "foryou" | "following";
type Live = { id: string; title: string; followed: boolean; host: { handle: string; displayName: string; avatarUrl: string | null } };
type Feed = { posts: Post[]; next: { before?: string; page?: number } | null; live?: Live[] };

/**
 * Home: the social feed. "For you" ranks everyone's posts, "Following" is people you follow, newest first.
 * Sellers who are live right now sit in a row of red rings across the top. The + button posts (and, for
 * sellers, goes live or lists an item). Your photo opens the side menu.
 */
export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>("foryou");
  const [posts, setPosts] = useState<Post[]>([]);
  const [live, setLive] = useState<Live[]>([]);
  const [next, setNext] = useState<Feed["next"]>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<any>(null);
  const [menu, setMenu] = useState(false);
  const req = useRef(0);
  const list = useRef<FlatList>(null);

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
    setPosts([]);
    setNext(null);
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

  async function plus() {
    if (!me?.canSell) return router.push("/post/new");
    const i = await choose("Create", ["Post", "Go live", "List an item"]);
    if (i === 0) router.push("/post/new");
    if (i === 1 || i === 2) router.push("/sell");
  }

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
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      {/* Top bar: your photo (menu), the Haven mark (back to top), the bell. Then For you / Following. */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.paper, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <View style={{ height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 14 }}>
          <Pressable onPress={() => setMenu(true)} hitSlop={10} accessibilityLabel="Open menu" style={{ width: 80 }}>
            <Avatar uri={me?.user.avatarUrl} name={me?.user.displayName} size={32} />
          </Pressable>
          <Pressable onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })} accessibilityLabel="Back to top">
            <Image source={require("../../assets/mark.png")} style={{ width: 30, height: 30 }} accessibilityLabel="Haven" />
          </Pressable>
          <View style={{ width: 80, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 2 }}>
            <Pressable onPress={() => router.push("/search")} hitSlop={10} accessibilityLabel="Search people" style={{ marginRight: 16 }}>
              <Icon name="search" size={22} color={c.ink} />
            </Pressable>
            <Bell />
          </View>
        </View>
        <View style={{ flexDirection: "row" }}>
          {(["foryou", "following"] as const).map((t) => (
            <Pressable key={t} onPress={() => (t === tab ? list.current?.scrollToOffset({ offset: 0, animated: true }) : setTab(t))} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={{ flex: 1, alignItems: "center", paddingTop: 10 }}>
              <T size={15} weight={tab === t ? "800" : "600"} color={tab === t ? c.ink : c.muted}>{t === "foryou" ? "For you" : "Following"}</T>
              <View style={{ height: 4, width: t === "foryou" ? 58 : 70, borderRadius: 2, marginTop: 10, backgroundColor: tab === t ? c.brand : "transparent" }} />
            </Pressable>
          ))}
        </View>
      </View>

      <FlatList
        ref={list}
        data={posts}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => <PostCard post={item} onDeleted={(id) => setPosts((x) => x.filter((p) => p.id !== id))} />}
        onEndReached={() => next && !loading && load(next)}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl tintColor={c.muted} refreshing={refreshing} onRefresh={() => (setRefreshing(true), load())} />}
        contentContainerStyle={{ paddingBottom: 100, flexGrow: 1 }}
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
              <Empty title="Be the first to post">Share a new drop, a pallet you just picked up, or when your next show starts.</Empty>
            </View>
          )
        }
        ListFooterComponent={loading && posts.length > 0 ? <ActivityIndicator color={c.brand} style={{ marginVertical: 16 }} /> : undefined}
      />

      <Pressable
        onPress={plus}
        accessibilityRole="button"
        accessibilityLabel={me?.canSell ? "Create: post, go live or list an item" : "New post"}
        style={({ pressed }) => ({ position: "absolute", right: 18, bottom: 22, width: 58, height: 58, borderRadius: 29, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } })}
      >
        <Icon name="add" size={32} color="#fff" />
      </Pressable>

      <SideMenu open={menu} onClose={() => setMenu(false)} />
    </View>
  );
}
