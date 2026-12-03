import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from "react-native";
import { formatMoney } from "@haven/shared";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { block, choose, report } from "@/lib/safety";
import { manageListing } from "@/lib/listing";
import { SITE } from "@/components/LiveShow";
import { Avatar, Chip, Empty, ErrorNote, Icon, Loading, T, minPrice, stock, useColors } from "@/components/ui";
import { ReviewSection } from "@/components/Reviews";
import { AutoCarousel } from "@/components/AutoCarousel";
import { PostCard, RichText, SellerBadge, type Post } from "@/components/PostCard";

const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
const when = (d: string) => new Date(d).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Tab = "posts" | "shop" | "videos" | "replies" | "media" | "likes" | "reviews" | "about";
type PostTab = "posts" | "replies" | "media" | "likes";
const POST_TABS: Tab[] = ["posts", "replies", "media", "likes"];
const TAB_LABEL: Record<Tab, string> = { posts: "Posts", shop: "Shop", videos: "Videos", replies: "Replies", media: "Media", likes: "Likes", reviews: "Reviews", about: "About" };
type Sort = "new" | "price_low" | "price_high";

/**
 * Everyone's profile. Sellers' profiles are their shop too: live-now banner, shop stats, upcoming shows, and a
 * searchable Shop tab where you can add things to your cart without leaving. Everyone has Videos and About.
 */
export default function Profile() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  return <ProfileView handle={handle} />;
}

/** The profile itself, also shown as your own profile on the Profile tab (with your handle). */
export function ProfileView({ handle, ownTab }: { handle: string; ownTab?: boolean }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const { me, reload: reloadMe } = useMe();
  const profile = useApi<any>(`/users/${handle}`);
  const videos = useApi<any[]>(`/users/${handle}/videos`);
  const [tab, setTab] = useState<Tab | null>(null);
  const [err, setErr] = useState<any>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);
  const shop = useShop(handle!, !!profile.data?.seller && !profile.data?.blocked);
  // Sellers open on Shop, everyone else on Posts.
  const showing: Tab = tab ?? (profile.data?.seller && !profile.data?.blocked ? "shop" : "posts");
  const feed = usePosts(handle!, POST_TABS.includes(showing) ? (showing as PostTab) : null);

  useEffect(() => () => clearTimeout(toastTimer.current), []);
  // Coming back from Edit profile or a follower list: show the latest. A changed username moves this screen to the new one.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) return void (first.current = false);
      if (!ownTab && profile.data?.isMe && me && me.user.handle !== handle) router.setParams({ handle: me.user.handle });
      else profile.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile.data?.isMe, me?.user.handle, handle]),
  );
  const say = (m: string) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  if (profile.loading && !profile.data) return <Loading />;
  if (profile.error || !profile.data) return <View style={{ padding: 16 }}><ErrorNote error={profile.error} /></View>;
  const p = profile.data;
  const seller = p.blocked ? null : p.seller;
  const current: Tab = tab ?? (seller ? "shop" : "posts");
  const postTab = POST_TABS.includes(current);
  const inset = postTab ? 16 : 0;
  const cover: string | null = p.blocked ? null : p.coverUrl ?? seller?.storefront?.bannerUrl ?? null;
  const tabs: Tab[] = seller ? ["shop", "posts", "videos", "replies", "media", "reviews", "about"] : ["posts", "replies", "media", "videos", "likes", "about"];

  // Haven staff can't be blocked, and staff don't block people. Staff get account help instead.
  const staffViewer = !!me?.user.staffRole;
  const canBlock = !p.isStaff && !staffViewer;
  const staffActions = staffViewer ? [{ label: "Account help", run: () => router.push(`/account-help/${p.id}`) }] : [];

  async function toggleFollow() {
    const next = !p.followedByMe;
    setErr(null);
    profile.setData((d: any) => ({ ...d, followedByMe: next, followerCount: d.followerCount + (next ? 1 : -1) }));
    try {
      await api(`/users/${p.id}/follow`, { method: next ? "POST" : "DELETE" });
      if (next && seller) say(`You'll get a notification when ${p.displayName} goes live.`);
    } catch (e) {
      setErr(e);
      profile.reload();
    }
  }

  async function share() {
    const url = `${SITE}/u/${p.handle}`;
    const message = seller ? `Shop ${seller.storefront?.name ?? p.displayName} on Haven` : `${p.displayName} on Haven`;
    try {
      await Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}` });
    } catch {
      /* dismissed */
    }
  }

  /** The "Following" button: like TikTok, it opens unfollow, block and report. */
  async function followingMenu() {
    if (!me) return;
    await pick([
      { label: "Unfollow", run: toggleFollow },
      ...(canBlock ? [{ label: `Block @${p.handle}`, destructive: true, run: async () => void ((await block(p.handle)) && (await Promise.all([reloadMe(), profile.reload(), videos.reload()]))) }] : []),
      ...staffActions,
      { label: `Report @${p.handle}`, run: () => report("user", p.id, `@${p.handle}`) },
    ]);
  }

  /** Show a menu of actions and run the one picked. */
  async function pick(items: { label: string; destructive?: boolean; run: () => unknown }[]) {
    const d = items.findIndex((x) => x.destructive);
    const i = await choose(`@${p.handle}`, items.map((x) => x.label), d < 0 ? undefined : d);
    if (i >= 0) await items[i].run();
  }

  function message() {
    if (!me) return router.push("/login");
    router.push(`/messages/${p.handle}`);
  }

  async function more() {
    if (!me || p.isMe) return;
    await pick([
      ...staffActions,
      { label: `Report @${p.handle}`, run: () => report("user", p.id, `@${p.handle}`) },
      ...(p.blockedByMe
        ? [{ label: `Unblock @${p.handle}`, run: async () => (await api(`/users/${p.handle}/block`, { method: "DELETE" }).catch(setErr), await Promise.all([reloadMe(), profile.reload(), videos.reload()])) }]
        : canBlock
          ? [{ label: `Block @${p.handle}`, destructive: true, run: async () => void ((await block(p.handle)) && (await Promise.all([reloadMe(), profile.reload(), videos.reload()]))) }]
          : []),
    ]);
  }

  async function addToCart(prod: any) {
    const v = prod.variants.find((x: any) => x.quantity > 0);
    if (!v) return;
    try {
      await api("/cart/items", { body: { variantId: v.id, quantity: 1 } });
      say(`${prod.title} is in your cart`);
    } catch (e: any) {
      say(e?.message ?? "Couldn't add that. Try again.");
    }
  }

  const joined = new Date(p.createdAt).toLocaleDateString([], { month: "long", year: "numeric" });
  const header = (
    <View style={{ gap: 12, paddingBottom: 6, paddingHorizontal: inset }}>
      {/* Banner, then the photo overlapping it on the left with the buttons on the right. A live seller gets a red ring and a LIVE tag. */}
      <View>
        <Pressable
          disabled={!p.isMe}
          onPress={() => router.push("/profile/edit")}
          accessibilityLabel={p.isMe ? "Change your cover photo" : undefined}
          style={{ height: 150, marginHorizontal: -16, backgroundColor: c.brand + "33", overflow: "hidden" }}
        >
          {cover ? (
            <Image source={{ uri: cover }} style={{ width: "100%", height: "100%" }} />
          ) : (
            <View style={{ flex: 1, flexDirection: "row" }}>
              <View style={{ flex: 1, backgroundColor: c.brand + "40" }} />
              <View style={{ flex: 1, backgroundColor: c.ai + "35" }} />
              <View style={{ flex: 1, backgroundColor: c.live + "30" }} />
            </View>
          )}
          {p.isMe && !cover && (
            <View style={{ position: "absolute", right: 12, top: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#000000aa", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
              <Icon name="camera" size={13} color="#fff" />
              <T size={12} weight="700" color="#fff">Add cover</T>
            </View>
          )}
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: -36 }}>
          <Pressable
            disabled={!seller?.liveNow && !p.isMe}
            onPress={() => (seller?.liveNow ? router.push(`/live/${seller.liveNow.id}`) : router.push("/profile/edit"))}
            accessibilityLabel={seller?.liveNow ? `${p.displayName} is live. Watch now` : p.isMe ? "Change your profile photo" : undefined}
          >
            <View style={{ borderRadius: 999, borderWidth: 3, borderColor: seller?.liveNow ? c.live : c.paper, padding: 2, backgroundColor: c.paper }}>
              <Avatar uri={p.avatarUrl} name={p.displayName} size={76} />
            </View>
            {seller?.liveNow && (
              <View style={{ position: "absolute", bottom: -6, alignSelf: "center", backgroundColor: c.live, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 2, borderColor: c.paper }}>
                <T size={11} weight="800" color="#fff">LIVE</T>
              </View>
            )}
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 2 }}>
            {p.isMe ? (
              <>
                <Round icon="share-outline" onPress={share} label="Share profile" />
                <Round icon="chatbubbles-outline" onPress={() => router.push("/messages")} label="Messages" />
                <Pill label="Edit profile" onPress={() => router.push("/profile/edit")} />
              </>
            ) : p.blocked ? (
              <>
                <Round icon="share-outline" onPress={share} label="Share" />
                {me && <Round icon="ellipsis-horizontal" onPress={more} label={canBlock ? "More: report or block" : "More"} />}
              </>
            ) : (
              <>
                {me && <Round icon="ellipsis-horizontal" onPress={more} label={canBlock ? "More: report or block" : "More"} />}
                <Round icon="mail-outline" onPress={message} label="Message" />
                {p.followedByMe ? <Pill label="Following" onPress={followingMenu} accessibilityLabel={canBlock ? "Following. Unfollow, block or report" : "Following. Unfollow or report"} /> : <Pill label="Follow" onPress={toggleFollow} tone="solid" />}
              </>
            )}
          </View>
        </View>
      </View>

      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <T size={22} weight="800" lines={1} style={{ flexShrink: 1 }}>{p.displayName}</T>
          {seller && <SellerBadge size={17} />}
        </View>
        <T size={15} color={c.muted} lines={1}>@{p.handle}</T>
      </View>
      {(p.isStaff || (p.accountStatus && p.accountStatus !== "ACTIVE")) && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          {p.isStaff && <Chip label="Haven team" color={c.brand} />}
          {p.accountStatus && p.accountStatus !== "ACTIVE" && <Chip label={`Account ${p.accountStatus.toLowerCase()}`} color={c.live} />}
        </View>
      )}
      {p.bio ? <RichText text={p.bio} /> : seller?.storefront?.description ? <RichText text={seller.storefront.description} /> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
        {seller && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="storefront-outline" size={15} color={c.muted} />
            <T size={14} color={c.muted} lines={1}>{seller.storefront?.name ?? seller.businessName}</T>
          </View>
        )}
        {seller?.stats?.rating != null && (
          <Pressable onPress={() => setTab("reviews")} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="star" size={14} color={c.warn} />
            <T size={14} color={c.muted}>{seller.stats.rating.toFixed(1)} ({seller.stats.reviewCount})</T>
          </Pressable>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="calendar-outline" size={15} color={c.muted} />
          <T size={14} color={c.muted}>Joined {joined}</T>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 16 }}>
        <Pressable onPress={() => router.push(`/follows/${p.handle}?tab=following`)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Following ${p.followingCount}. See who`}>
          <T size={14}><T size={14} weight="800">{compact(p.followingCount)}</T> <T size={14} color={c.muted}>Following</T></T>
        </Pressable>
        <Pressable onPress={() => router.push(`/follows/${p.handle}?tab=followers`)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${p.followerCount} followers. See who`}>
          <T size={14}><T size={14} weight="800">{compact(p.followerCount)}</T> <T size={14} color={c.muted}>{p.followerCount === 1 ? "Follower" : "Followers"}</T></T>
        </Pressable>
      </View>

      <ErrorNote error={err} />
      {p.blockedByMe && <T size={13} color={c.muted}>You blocked @{p.handle}. You won't see each other's shop, videos, comments or chat.</T>}

      {seller?.liveNow && (
        <Pressable onPress={() => router.push(`/live/${seller.liveNow.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.live, borderRadius: 16, padding: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#ffffff33", alignItems: "center", justifyContent: "center" }}>
            <Icon name="radio" size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <T size={12} weight="800" color="#fff">LIVE NOW</T>
            <T size={15} weight="700" color="#fff" lines={1}>{seller.liveNow.title}</T>
          </View>
          <T size={14} weight="800" color="#fff">Watch</T>
          <Icon name="chevron-forward" size={18} color="#fff" />
        </Pressable>
      )}

      {/* Shop numbers. Only real counts. */}
      {seller && (
        <AutoCarousel itemWidth={104}>
          <Stat icon="cube" value={compact(seller.stats.unitsSold)} label="Units sold" color={c.brandLight} onPress={() => setTab("shop")} />
          <Stat icon="star" value={seller.stats.rating != null ? seller.stats.rating.toFixed(1) : "New"} label={seller.stats.reviewCount ? `${seller.stats.reviewCount} reviews` : "No reviews yet"} color={c.warn} onPress={() => setTab("reviews")} />
          <Stat icon="pricetags" value={compact(seller.stats.products)} label="Products" color={c.ai} onPress={() => setTab("shop")} />
          <Stat icon="people" value={compact(p.followerCount)} label="Followers" color={c.live} onPress={() => router.push(`/follows/${p.handle}?tab=followers`)} />
          <Stat icon="receipt" value={compact(seller.stats.orders)} label="Orders" color={c.ok} onPress={() => (p.isMe ? router.push("/earnings") : setTab("shop"))} />
        </AutoCarousel>
      )}

      {seller?.upcoming?.length > 0 && (
        <View style={{ gap: 8 }}>
          <T size={17} weight="800">Upcoming shows</T>
          <AutoCarousel itemWidth={150} gap={10} speed={50}>
            {seller.upcoming.map((s: any) => (
              <Pressable key={s.id} onPress={() => router.push(`/live/${s.id}`)} style={{ width: 150, borderRadius: 14, overflow: "hidden", backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
                <View style={{ height: 96, backgroundColor: c.line, alignItems: "center", justifyContent: "center" }}>
                  {s.coverUrl ? <Image source={{ uri: s.coverUrl }} style={{ width: "100%", height: "100%" }} /> : <Icon name="calendar" size={28} color={c.muted} />}
                </View>
                <View style={{ padding: 8, gap: 2 }}>
                  <T size={13} weight="700" lines={2}>{s.title}</T>
                  {s.scheduledFor && <T size={11} weight="600" color={c.brandLight}>{when(s.scheduledFor)}</T>}
                </View>
              </Pressable>
            ))}
          </AutoCarousel>
          {!p.isMe && !p.followedByMe && <T size={12} color={c.muted}>Follow to get a notification when the show starts.</T>}
        </View>
      )}

      {/* Tabs. They scroll sideways when there are more than fit. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, borderBottomWidth: 1, borderBottomColor: c.line }} contentContainerStyle={{ paddingHorizontal: 6, minWidth: width }}>
        {tabs.map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={{ flexGrow: 1, alignItems: "center", paddingTop: 12, paddingHorizontal: 12 }} accessibilityRole="tab" accessibilityState={{ selected: current === t }}>
            <T size={15} weight={current === t ? "800" : "600"} color={current === t ? c.ink : c.muted}>
              {t === "shop" && seller?.stats?.products ? `Shop ${compact(seller.stats.products)}` : TAB_LABEL[t]}
            </T>
            <View style={{ height: 4, alignSelf: "stretch", borderRadius: 2, marginTop: 10, backgroundColor: current === t ? c.brand : "transparent" }} />
          </Pressable>
        ))}
      </ScrollView>

      {current === "shop" && <ShopTools shop={shop} />}
    </View>
  );

  const pad = 16;
  const shopTile = (width - pad * 2 - 10) / 2;
  const videoTile = (width - pad * 2 - 8) / 3;

  return (
    <>
      <Stack.Screen
        options={{
          title: p.isMe ? "Your profile" : seller?.storefront?.name ?? p.displayName,
          headerRight: () => (
            <Pressable onPress={() => router.push("/cart")} hitSlop={10} accessibilityLabel="Cart">
              <Icon name="cart-outline" size={24} color={c.ink} />
            </Pressable>
          ),
        }}
      />
      {postTab ? (
        <FlatList
          key="posts"
          data={feed.items}
          keyExtractor={(x) => x.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: 40 }}
          onEndReached={feed.more}
          onEndReachedThreshold={0.6}
          renderItem={({ item }) => <PostCard post={item} onDeleted={feed.remove} />}
          ListEmptyComponent={
            feed.loading ? (
              <ActivityIndicator color={c.brand} style={{ marginTop: 20 }} />
            ) : (
              <View style={{ padding: 16 }}>
                <Empty title={current === "posts" ? (p.isMe ? "You haven't posted yet" : "No posts yet") : current === "replies" ? "No replies yet" : current === "media" ? "No photos yet" : "No likes yet"}>
                  {p.isMe && current === "posts" ? "Share a new drop, a deal, or when your next show starts. Tap + on Home." : undefined}
                </Empty>
              </View>
            )
          }
          ListFooterComponent={feed.loading && feed.items.length ? <ActivityIndicator color={c.brand} style={{ marginVertical: 12 }} /> : undefined}
        />
      ) : current === "shop" ? (
        <FlatList
          key="shop"
          data={shop.items}
          keyExtractor={(x) => x.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ padding: pad, paddingTop: 0, gap: 10, paddingBottom: 40 }}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          onEndReached={shop.more}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={
            shop.loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 20 }} /> : <Empty title={shop.q ? `Nothing matches "${shop.q}"` : "No products yet"}>{shop.q ? "Try another word, like a color or size." : p.isMe ? "Products you list show up here." : "Check back soon."}</Empty>
          }
          ListFooterComponent={shop.loading && shop.items.length ? <ActivityIndicator color={c.brand} /> : undefined}
          renderItem={({ item }) => <ShopCard p={item} width={shopTile} onAdd={p.isMe ? undefined : () => addToCart(item)} onManage={p.isMe ? async () => { if (await manageListing(item)) shop.remove(item.id); } : undefined} />}
        />
      ) : current === "videos" ? (
        <FlatList
          key="videos"
          data={p.blocked ? [] : videos.data ?? []}
          keyExtractor={(v) => v.id}
          numColumns={3}
          columnWrapperStyle={{ gap: 4 }}
          contentContainerStyle={{ padding: pad, paddingTop: 0, gap: 4, paddingBottom: 40 }}
          ListHeaderComponent={header}
          ListEmptyComponent={videos.loading ? undefined : <Empty title="No videos yet" />}
          renderItem={({ item: v }) => (
            <Pressable onPress={() => router.push(`/video/${v.id}`)} style={{ width: videoTile, height: videoTile * 1.6, borderRadius: 8, overflow: "hidden", backgroundColor: c.line }}>
              {v.posterUrl && <Image source={{ uri: v.posterUrl }} style={{ width: "100%", height: "100%" }} />}
              <View style={{ position: "absolute", left: 6, bottom: 4, flexDirection: "row", alignItems: "center", gap: 2 }}>
                <Icon name="play" size={11} color="#fff" />
                <T size={11} weight="700" color="#fff">{compact(v.viewCount)}</T>
              </View>
            </Pressable>
          )}
        />
      ) : current === "reviews" && seller ? (
        <ScrollView contentContainerStyle={{ padding: pad, paddingTop: 0, paddingBottom: 40 }}>
          {header}
          <View style={{ marginTop: 14 }}>
            <ReviewSection path={`/users/${p.handle}/reviews`} sellerId={seller.id} showProduct empty="No reviews yet. Buyers can rate this shop after their order ships." />
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: pad, paddingTop: 0, paddingBottom: 40 }}>
          {header}
          <About p={p} seller={seller} />
        </ScrollView>
      )}
      {toast && (
        <View pointerEvents="none" style={{ position: "absolute", bottom: 30, alignSelf: "center", backgroundColor: "rgba(11,19,28,0.95)", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: c.line }}>
          <T size={13} weight="600" color="#fff">{toast}</T>
        </View>
      )}
    </>
  );
}

/** Someone's posts, replies, photos or likes, a page at a time. */
function usePosts(handle: string, filter: PostTab | null) {
  const [items, setItems] = useState<Post[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);
  const load = useCallback(
    async (before?: string) => {
      if (!filter) return;
      const n = ++req.current;
      setLoading(true);
      try {
        const r = await api<{ posts: Post[]; next: { before: string } | null }>(`/users/${handle}/posts?filter=${filter}${before ? `&before=${encodeURIComponent(before)}` : ""}`);
        if (n !== req.current) return;
        setItems((cur) => (before ? [...cur, ...r.posts] : r.posts));
        setNext(r.next?.before ?? null);
      } catch {
        /* keep what we have */
      } finally {
        if (n === req.current) setLoading(false);
      }
    },
    [handle, filter],
  );
  useEffect(() => {
    setItems([]);
    load();
  }, [load]);
  return { items, loading, more: () => next && !loading && load(next), remove: (id: string) => setItems((x) => x.filter((p) => p.id !== id)), reload: () => load() };
}

/** The seller's products, searchable and sortable, a page at a time. */
function useShop(handle: string, enabled: boolean) {
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);

  const load = useCallback(
    async (offset: number) => {
      if (!enabled) return;
      const n = ++req.current;
      setLoading(true);
      try {
        const qs = new URLSearchParams({ sort, offset: String(offset), limit: "24", ...(q ? { q } : {}) }).toString();
        const r = await api<any>(`/users/${handle}/products?${qs}`);
        if (n !== req.current) return;
        setItems((cur) => (offset ? [...cur, ...r.products] : r.products));
        setTotal(r.total);
        setNext(r.next);
      } catch {
        /* keep what we have */
      } finally {
        if (n === req.current) setLoading(false);
      }
    },
    [handle, q, sort, enabled],
  );

  useEffect(() => {
    load(0);
  }, [load]);
  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(t);
  }, [typed]);

  // Drop a listing the seller just hid or deleted from their own shop.
  const remove = (id: string) => {
    setItems((cur) => cur.filter((x) => x.id !== id));
    setTotal((t) => Math.max(0, t - 1));
  };
  return { q, typed, setTyped, sort, setSort, items, total, loading, remove, more: () => next != null && !loading && load(next) };
}

function ShopTools({ shop }: { shop: ReturnType<typeof useShop> }) {
  const c = useColors();
  const sorts: [Sort, string][] = [["new", "Newest"], ["price_low", "Price: low"], ["price_high", "Price: high"]];
  return (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: c.brand, borderRadius: 14, paddingHorizontal: 12, backgroundColor: c.card }}>
        <Icon name="search" size={18} color={c.brandLight} />
        <TextInput
          value={shop.typed}
          onChangeText={shop.setTyped}
          placeholder="Search by name, color, size…"
          placeholderTextColor={c.muted}
          returnKeyType="search"
          autoCorrect={false}
          style={{ flex: 1, color: c.ink, fontSize: 15, paddingVertical: 11 }}
        />
        {!!shop.typed && (
          <Pressable onPress={() => shop.setTyped("")} hitSlop={10} accessibilityLabel="Clear search">
            <Icon name="close-circle" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {sorts.map(([k, label]) => (
          <Pressable key={k} onPress={() => shop.setSort(k)} style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: shop.sort === k ? c.ink : c.card, borderWidth: 1, borderColor: shop.sort === k ? c.ink : c.line }}>
            <T size={12} weight="700" color={shop.sort === k ? c.paper : c.ink}>{label}</T>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <T size={12} color={c.muted}>{shop.total} {shop.total === 1 ? "item" : "items"}</T>
      </View>
    </View>
  );
}

function ShopCard({ p, width, onAdd, onManage }: { p: any; width: number; onAdd?: () => void; onManage?: () => void }) {
  const c = useColors();
  const left = stock(p);
  const price = minPrice(p);
  return (
    <Pressable onPress={() => router.push(`/p/${p.id}`)} style={{ width, borderRadius: 16, overflow: "hidden", backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
      <View style={{ width, height: width, backgroundColor: "#f4f7fa" }}>
        {p.media?.[0] && <Image source={{ uri: p.media[0].url }} style={{ width, height: width }} resizeMode="cover" />}
        {left === 0 && (
          <View style={{ position: "absolute", top: 8, left: 8, backgroundColor: "#000a", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <T size={11} weight="800" color="#fff">SOLD OUT</T>
          </View>
        )}
        {onManage && (
          <Pressable onPress={onManage} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Hide or delete ${p.title}`} style={{ position: "absolute", top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: "#000000aa", alignItems: "center", justifyContent: "center" }}>
            <Icon name="ellipsis-horizontal" size={18} color="#fff" />
          </Pressable>
        )}
      </View>
      <View style={{ padding: 10, gap: 3 }}>
        <T size={13} weight="700" lines={2} style={{ minHeight: 34 }}>{p.title}</T>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <View style={{ flex: 1, gap: 1 }}>
            <T size={15} weight="800" color={c.brandLight}>{price == null ? "" : formatMoney(price)}</T>
            {left > 0 && left <= 3 ? <T size={11} weight="700" color={c.warn}>Only {left} left</T> : <T size={11} color={c.muted}>{left === 0 ? "Sold out" : "In stock"}</T>}
          </View>
          {onAdd && (
            <Pressable onPress={onAdd} disabled={left === 0} hitSlop={6} accessibilityLabel={`Add ${p.title} to cart`} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: left === 0 ? c.line : c.brand, alignItems: "center", justifyContent: "center" }}>
              <Icon name="cart" size={17} color="#fff" />
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function About({ p, seller }: { p: any; seller: any }) {
  const c = useColors();
  const row = (icon: any, title: string, body?: string | null) =>
    body ? (
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Icon name={icon} size={18} color={c.brandLight} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={13} weight="700" color={c.muted}>{title}</T>
          <T size={14}>{body}</T>
        </View>
      </View>
    ) : null;
  return (
    <View style={{ gap: 16, paddingTop: 14 }}>
      {row("person", "Bio", p.bio)}
      {seller && row("storefront", "Shop", [seller.storefront?.name ?? seller.businessName, seller.storefront?.description].filter(Boolean).join("\n"))}
      {seller && row("cube", "Shipping", seller.storefront?.shippingPolicy ?? "The seller hasn't added a shipping policy yet.")}
      {seller && row("return-down-back", "Returns", seller.storefront?.returnPolicy ?? "The seller hasn't added a return policy yet.")}
      {row("calendar", "On Haven since", new Date(seller?.since ?? p.createdAt).toLocaleDateString([], { month: "long", year: "numeric" }))}
      {row("shield-checkmark", "Safe buying", seller ? "Every Haven seller is reviewed by our team before they can sell. Payments go through Haven, never straight to the seller." : null)}
    </View>
  );
}

/** A rounded text button: outlined, or solid white for Follow. */
function Pill({ label, onPress, tone = "outline", accessibilityLabel }: { label: string; onPress: () => void; tone?: "outline" | "solid"; accessibilityLabel?: string }) {
  const c = useColors();
  const solid = tone === "solid";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 18, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: solid ? c.ink : "transparent", borderWidth: 1, borderColor: solid ? c.ink : c.muted, opacity: pressed ? 0.8 : 1 })}
    >
      <T size={15} weight="800" color={solid ? c.paper : c.ink}>{label}</T>
    </Pressable>
  );
}

/** A round icon button next to the profile photo. */
function Round({ icon, onPress, label }: { icon: any; onPress: () => void; label: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: c.muted, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={18} color={c.ink} />
    </Pressable>
  );
}

function Stat({ icon, value, label, color, onPress }: { icon: any; value: string; label: string; color: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${value} ${label}`} style={({ pressed }) => ({ width: 104, borderRadius: 16, backgroundColor: c.card, borderWidth: 1, borderColor: pressed ? color : c.line, padding: 10, gap: 4, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color + "26", alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={15} color={color} />
      </View>
      <T size={18} weight="800">{value}</T>
      <T size={11} color={c.muted} lines={1}>{label}</T>
    </Pressable>
  );
}
