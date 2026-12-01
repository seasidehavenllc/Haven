import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, Share, Text, View } from "react-native";
import { formatMoney } from "@haven/shared";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { block, choose, report } from "@/lib/safety";
import { SITE } from "./LiveShow";
import { Avatar, Icon, T, useColors, type IconName } from "./ui";

export type PostAuthor = { id: string; handle: string; displayName: string; avatarUrl: string | null; isSeller: boolean };
export type Post = {
  id: string;
  body: string;
  imageUrl: string | null;
  createdAt: string;
  likeCount: number;
  replyCount: number;
  repostCount: number;
  likedByMe: boolean;
  repostedByMe: boolean;
  author: PostAuthor;
  product: { id: string; title: string; imageUrl: string | null; priceCents: number | null; inStock: boolean } | null;
  stream: { id: string; title: string; status: string; scheduledFor: string | null; startedAt: string | null } | null;
  replyTo: { id: string; handle: string } | null;
  repostOf?: Post | null;
};

export const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));

/** "now", "5m", "3h", "2d", then the date. */
export function ago(d: string) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  const date = new Date(d);
  return date.toLocaleDateString([], { month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() ? { year: "2-digit" } : {}) });
}

/** Post text with #tags and @mentions in the brand colour. Tap a mention to open that profile. */
export function RichText({ text, size = 15 }: { text: string; size?: number }) {
  const c = useColors();
  const parts = text.split(/([#@][A-Za-z0-9_]+)/g);
  return (
    <Text style={{ color: c.ink, fontSize: size, lineHeight: size * 1.35 }}>
      {parts.map((p, i) =>
        /^[#@][A-Za-z0-9_]+$/.test(p) ? (
          <Text key={i} style={{ color: c.brandLight }} onPress={p.startsWith("@") ? () => router.push(`/u/${p.slice(1).toLowerCase()}`) : undefined}>
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

/** The little shop badge next to a seller's name. */
export const SellerBadge = ({ size = 14 }: { size?: number }) => {
  const c = useColors();
  return (
    <View accessibilityLabel="Haven seller" style={{ width: size + 2, height: size + 2, borderRadius: (size + 2) / 2, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
      <Icon name="storefront" size={size * 0.62} color="#fff" />
    </View>
  );
};

/**
 * One post in a feed: photo, name, @handle and time, the text, an optional photo, product or show to shop,
 * then reply, repost, like and share. A repost shows the original with "Name reposted" on top; likes and
 * reposts always land on the original.
 */
export function PostCard({ post, onDeleted, big }: { post: Post; onDeleted?: (id: string) => void; big?: boolean }) {
  const c = useColors();
  const { me } = useMe();
  const shown = post.repostOf ?? post;
  const [s, setS] = useState({ liked: shown.likedByMe, likes: shown.likeCount, reposted: shown.repostedByMe, reposts: shown.repostCount });
  useEffect(() => setS({ liked: shown.likedByMe, likes: shown.likeCount, reposted: shown.repostedByMe, reposts: shown.repostCount }), [shown.id, shown.likedByMe, shown.likeCount, shown.repostedByMe, shown.repostCount]);
  const a = shown.author;
  const mine = me?.user.id === a.id;

  async function like() {
    const on = !s.liked;
    setS((x) => ({ ...x, liked: on, likes: x.likes + (on ? 1 : -1) }));
    try {
      const r = await api<{ likeCount: number }>(`/posts/${shown.id}/like`, { method: on ? "POST" : "DELETE" });
      setS((x) => ({ ...x, likes: r.likeCount }));
    } catch {
      setS((x) => ({ ...x, liked: !on, likes: x.likes + (on ? -1 : 1) }));
    }
  }

  async function repost() {
    const i = await choose("", [s.reposted ? "Undo repost" : "Repost", "Reply"], s.reposted ? 0 : undefined);
    if (i === 1) return reply();
    if (i !== 0) return;
    const on = !s.reposted;
    setS((x) => ({ ...x, reposted: on, reposts: x.reposts + (on ? 1 : -1) }));
    try {
      const r = await api<{ repostCount: number }>(`/posts/${shown.id}/repost`, { method: on ? "POST" : "DELETE" });
      setS((x) => ({ ...x, reposts: r.repostCount }));
      if (!on && post.repostOf && post.author.id === me?.user.id) onDeleted?.(post.id);
    } catch {
      setS((x) => ({ ...x, reposted: !on, reposts: x.reposts + (on ? -1 : 1) }));
    }
  }

  const reply = () => router.push(`/post/new?replyTo=${shown.id}&handle=${a.handle}`);

  async function share() {
    const url = `${SITE}/u/${a.handle}`;
    const message = shown.body ? `${a.displayName} on Haven: "${shown.body.slice(0, 140)}"` : `${a.displayName} on Haven`;
    try {
      await Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}` });
    } catch {
      /* dismissed */
    }
  }

  async function more() {
    if (mine) {
      const i = await choose("", ["Delete post"], 0);
      if (i === 0) {
        await api(`/posts/${shown.id}`, { method: "DELETE" }).catch(() => {});
        onDeleted?.(post.id);
      }
      return;
    }
    const i = await choose(`@${a.handle}`, ["Report post", `Block @${a.handle}`], 1);
    if (i === 0) await report("post", shown.id, "this post");
    if (i === 1 && (await block(a.handle))) onDeleted?.(post.id);
  }

  const open = () => !big && router.push(`/post/${shown.id}`);

  return (
    <Pressable onPress={open} disabled={big} style={({ pressed }) => ({ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, borderBottomWidth: big ? 0 : 1, borderBottomColor: c.line, backgroundColor: pressed ? c.card : "transparent" })}>
      {post.repostOf && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 30, marginBottom: 4 }}>
          <Icon name="repeat" size={14} color={c.muted} />
          <T size={13} weight="700" color={c.muted} lines={1} onPress={() => router.push(`/u/${post.author.handle}`)}>
            {post.author.id === me?.user.id ? "You reposted" : `${post.author.displayName} reposted`}
          </T>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {!big && (
          <Pressable onPress={() => router.push(`/u/${a.handle}`)} accessibilityLabel={`Open ${a.displayName}'s profile`}>
            <Avatar uri={a.avatarUrl} name={a.displayName} size={44} />
          </Pressable>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          {big ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Pressable onPress={() => router.push(`/u/${a.handle}`)}>
                <Avatar uri={a.avatarUrl} name={a.displayName} size={46} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <T size={16} weight="800" lines={1} style={{ flexShrink: 1 }}>{a.displayName}</T>
                  {a.isSeller && <SellerBadge />}
                </View>
                <T size={14} color={c.muted} lines={1}>@{a.handle}</T>
              </View>
              <Pressable onPress={more} hitSlop={10} accessibilityLabel="More">
                <Icon name="ellipsis-horizontal" size={18} color={c.muted} />
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <T size={15} weight="800" lines={1} style={{ flexShrink: 1 }}>{a.displayName}</T>
              {a.isSeller && <SellerBadge />}
              <T size={14} color={c.muted} lines={1} style={{ flexShrink: 2 }}>@{a.handle}</T>
              <T size={14} color={c.muted}>· {ago(shown.createdAt)}</T>
              <View style={{ flex: 1 }} />
              <Pressable onPress={more} hitSlop={10} accessibilityLabel="More">
                <Icon name="ellipsis-horizontal" size={16} color={c.muted} />
              </Pressable>
            </View>
          )}
          {shown.replyTo && (
            <T size={14} color={c.muted}>
              Replying to <T size={14} color={c.brandLight} onPress={() => router.push(`/u/${shown.replyTo!.handle}`)}>@{shown.replyTo.handle}</T>
            </T>
          )}
          {!!shown.body && <RichText text={shown.body} size={big ? 18 : 15} />}
          {shown.imageUrl && <Image source={{ uri: shown.imageUrl }} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 16, borderWidth: 1, borderColor: c.line, marginTop: 4, backgroundColor: c.card }} resizeMode="cover" />}
          {shown.stream && <ShowCard s={shown.stream} />}
          {shown.product && <ProductCard p={shown.product} />}
          {big && (
            <T size={14} color={c.muted} style={{ marginTop: 6 }}>
              {new Date(shown.createdAt).toLocaleString([], { hour: "numeric", minute: "2-digit", month: "short", day: "numeric", year: "numeric" })}
            </T>
          )}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4, marginRight: big ? 0 : 20, ...(big ? { borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line, paddingVertical: 4, marginTop: 10 } : {}) }}>
            <Action icon="chatbubble-outline" count={shown.replyCount} onPress={reply} label="Reply" />
            <Action icon="repeat" count={s.reposts} onPress={repost} active={s.reposted} color={c.ok} label={s.reposted ? "Undo repost" : "Repost"} />
            <Action icon={s.liked ? "heart" : "heart-outline"} count={s.likes} onPress={like} active={s.liked} color={c.live} label={s.liked ? "Unlike" : "Like"} />
            <Action icon="share-outline" onPress={share} label="Share" />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function Action({ icon, count, onPress, active, color, label }: { icon: IconName; count?: number; onPress: () => void; active?: boolean; color?: string; label: string }) {
  const c = useColors();
  const tint = active ? color! : c.muted;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, minWidth: 48 }}>
      <Icon name={icon} size={18} color={tint} />
      {!!count && <T size={13} color={tint}>{compact(count)}</T>}
    </Pressable>
  );
}

/** A product attached to a post: tap to open it. */
function ProductCard({ p }: { p: NonNullable<Post["product"]> }) {
  const c = useColors();
  return (
    <Pressable onPress={() => router.push(`/p/${p.id}`)} accessibilityLabel={`Shop ${p.title}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, padding: 8, marginTop: 4 }}>
      <View style={{ width: 56, height: 56, borderRadius: 10, overflow: "hidden", backgroundColor: "#f4f7fa" }}>{p.imageUrl && <Image source={{ uri: p.imageUrl }} style={{ width: 56, height: 56 }} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={14} weight="700" lines={2}>{p.title}</T>
        <T size={14} weight="800" color={c.brandLight}>{p.priceCents == null ? "" : formatMoney(p.priceCents)}{!p.inStock ? <T size={12} color={c.muted}>  Sold out</T> : null}</T>
      </View>
      <View style={{ backgroundColor: c.brand, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
        <T size={13} weight="800" color="#fff">Shop</T>
      </View>
    </Pressable>
  );
}

/** A live or upcoming show attached to a post. */
function ShowCard({ s }: { s: NonNullable<Post["stream"]> }) {
  const c = useColors();
  const live = s.status === "LIVE";
  const ended = s.status === "ENDED";
  return (
    <Pressable onPress={() => router.push(`/live/${s.id}`)} accessibilityLabel={live ? `Watch ${s.title} live` : s.title} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, padding: 12, marginTop: 4, backgroundColor: live ? c.live : c.card, borderWidth: 1, borderColor: live ? c.live : c.line }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: live ? "#ffffff33" : c.live + "26", alignItems: "center", justifyContent: "center" }}>
        <Icon name={live ? "radio" : ended ? "play-circle" : "calendar"} size={20} color={live ? "#fff" : c.live} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={11} weight="800" color={live ? "#fff" : c.live}>{live ? "LIVE NOW" : ended ? "SHOW ENDED" : s.scheduledFor ? `LIVE ${new Date(s.scheduledFor).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }).toUpperCase()}` : "UPCOMING SHOW"}</T>
        <T size={15} weight="700" color={live ? "#fff" : c.ink} lines={1}>{s.title}</T>
      </View>
      {!ended && <T size={14} weight="800" color={live ? "#fff" : c.brandLight}>{live ? "Watch" : "View"}</T>}
    </Pressable>
  );
}
