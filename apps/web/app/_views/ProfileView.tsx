"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { SafetyMenu, unblockUser } from "@/components/Safety";
import { Empty, ErrorNote, Loading, ProductCard } from "@/components/ui";
import { Avatar, TopTabs } from "@/components/layout";
import { Icon } from "@/components/icons";
import { PostCard, SellerBadge, type Post } from "@/components/PostCard";
import { VideoTile, type Video } from "@/components/VideoCard";
import { ReviewList } from "@/components/Reviews";

const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));

export default function Profile({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const router = useRouter();
  const { me } = useMe();
  const blockKey = me?.blockedUserIds?.join(",");
  const profile = useApi<any>(`/users/${handle}`, [blockKey]);
  const videos = useApi<Video[]>(`/users/${handle}/videos`, [blockKey]);
  const [err, setErr] = useState<any>(null);
  const [tab, setTab] = useState<"posts" | "shop" | "videos" | "reviews">("posts");
  if (profile.loading) return <Loading />;
  if (profile.error || !profile.data) return <ErrorNote error={profile.error} />;
  const p = profile.data;

  async function toggleFollow() {
    if (!me) return router.push(`/login?next=/u/${handle}`);
    const next = !p.followedByMe;
    setErr(null);
    profile.setData((d: any) => d && { ...d, followedByMe: next, followerCount: d.followerCount + (next ? 1 : -1) });
    try {
      await api(`/users/${p.id}/follow`, { method: next ? "POST" : "DELETE" });
    } catch (e) {
      setErr(e);
      profile.reload();
    }
  }

  const tabs = [
    { key: "posts" as const, label: "Posts" },
    ...(p.seller ? [{ key: "shop" as const, label: "Shop" }] : []),
    { key: "videos" as const, label: "Videos" },
    ...(p.seller ? [{ key: "reviews" as const, label: "Reviews" }] : []),
  ];
  const stat = (n: number, label: string) => (
    <span className="whitespace-nowrap">
      <b>{compact(n)}</b> <span className="text-muted">{label}</span>
    </span>
  );
  return (
    <div className="mx-auto max-w-4xl">
      {/* Cover, then the photo overlapping it, like the app's (and X's) profiles. */}
      <div className="-mx-4 h-36 overflow-hidden bg-gradient-to-br from-brand/50 via-card to-stage sm:mx-0 sm:h-52 sm:rounded-3xl">
        {(p.coverUrl ?? p.seller?.storefront?.bannerUrl) && <img src={p.coverUrl ?? p.seller.storefront.bannerUrl} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="px-1 sm:px-6">
        <div className="relative -mt-12 flex items-end justify-between gap-3 sm:-mt-16">
          <span className="rounded-full border-4 border-paper">
            <Avatar src={p.avatarUrl} name={p.displayName} size={96} />
          </span>
          <div className="flex flex-wrap justify-end gap-2 pb-1">
            {p.isMe && (
              <Link href="/settings/account" className="btn-ghost">
                Edit profile
              </Link>
            )}
            {me?.user.staffRole && !p.isMe && (
              <Link href={`/admin?user=${p.id}`} className="btn-ghost">
                Account help
              </Link>
            )}
            {/* Haven staff can't be blocked, and staff don't block people, so they only get Report. */}
            {me && !p.isMe && !p.blockedByMe && <SafetyMenu target="user" targetId={p.id} what={`@${p.handle}`} handle={p.isStaff || me.user.staffRole ? undefined : p.handle} />}
            {!p.isMe && !p.blocked && (
              <button className={p.followedByMe ? "btn-ghost" : "btn-primary"} onClick={toggleFollow}>
                {p.followedByMe ? "Following" : "Follow"}
              </button>
            )}
            {p.blockedByMe && (
              <button className="btn-ghost" onClick={() => unblockUser(p.handle).then(() => (profile.reload(), videos.reload())).catch(setErr)}>
                Unblock
              </button>
            )}
          </div>
        </div>
        <div className="mt-3">
          <h1 className="flex items-center gap-1.5 font-display text-2xl font-bold">
            {p.displayName}
            {p.seller && <SellerBadge />}
          </h1>
          <p className="text-muted">@{p.handle}</p>
          {(p.isStaff || (p.accountStatus && p.accountStatus !== "ACTIVE")) && (
            <div className="mt-1 flex gap-2">
              {p.isStaff && <span className="chip">Haven team</span>}
              {p.accountStatus && p.accountStatus !== "ACTIVE" && <span className="chip text-live">Account {p.accountStatus.toLowerCase()}</span>}
            </div>
          )}
          {p.bio && <p className="mt-2 max-w-xl whitespace-pre-wrap text-[15px]">{p.bio}</p>}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {stat(p.followerCount, p.followerCount === 1 ? "follower" : "followers")}
            {stat(p.followingCount, "following")}
            {stat(p.videoCount, p.videoCount === 1 ? "video" : "videos")}
            {p.seller?.stats?.reviewCount > 0 && (
              <button onClick={() => setTab("reviews")} className="whitespace-nowrap">
                <b>★ {Number(p.seller.stats.rating).toFixed(1)}</b> <span className="text-muted">({compact(p.seller.stats.reviewCount)} {p.seller.stats.reviewCount === 1 ? "review" : "reviews"})</span>
              </button>
            )}
          </div>
          {p.seller?.storefront && (
            <Link href={`/store/${p.seller.storefront.slug}`} className="panel mt-4 flex items-center gap-3 p-3 transition hover:border-brand/50 sm:max-w-md">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand-light">
                <Icon name="store" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.seller.storefront.name}</span>
                <span className="block truncate text-xs text-muted">Visit the store</span>
              </span>
              <Icon name="chevron" size={18} className="text-muted" />
            </Link>
          )}
        </div>
      </div>
      {p.blockedByMe && <p className="mt-4 text-sm text-muted">You blocked @{p.handle}. You won't see each other's videos, comments or chat.</p>}
      <ErrorNote error={err} />
      <TopTabs className="mt-6" tabs={tabs} active={tab} onSelect={setTab} />
      <div className="pt-4">
        {tab === "posts" && <Posts handle={p.handle} signedIn={!!me} blockKey={blockKey} />}
        {tab === "shop" && <Shop handle={p.handle} />}
        {tab === "videos" &&
          (videos.loading ? (
            <Loading />
          ) : !videos.data?.length ? (
            <Empty title="No videos yet" />
          ) : (
            <div className="grid grid-cols-3 gap-2 md:grid-cols-4">
              {videos.data.map((v) => <VideoTile key={v.id} v={v} />)}
            </div>
          ))}
        {tab === "reviews" && p.seller && !p.blocked && (
          <ReviewList path={`/users/${p.handle}/reviews`} sellerId={p.seller.id} showProduct empty="No reviews yet. Buyers can rate this shop after their order ships." />
        )}
      </div>
    </div>
  );
}

function Posts({ handle, signedIn, blockKey }: { handle: string; signedIn: boolean; blockKey?: string }) {
  const r = useApi<{ posts: Post[] }>(`/users/${handle}/posts?filter=posts`, [blockKey]);
  if (r.loading) return <Loading />;
  if (!r.data?.posts?.length) return <Empty title="No posts yet" />;
  return (
    <div className="md:rounded-2xl md:border md:border-line md:bg-card/40">
      {r.data.posts.map((p) => (
        <PostCard key={p.id} post={p} signedIn={signedIn} />
      ))}
    </div>
  );
}

function Shop({ handle }: { handle: string }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useApi<{ products: any[] }>(`/users/${handle}/products?limit=24${query ? `&q=${encodeURIComponent(query)}` : ""}`);
  return (
    <div>
      <div className="relative mb-4 sm:max-w-sm">
        <Icon name="search" size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input rounded-full pl-10" placeholder="Search this shop" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search this shop" />
      </div>
      {r.loading ? (
        <Loading />
      ) : !r.data?.products?.length ? (
        <Empty title={query ? "Nothing matches" : "No products yet"} />
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4">
          {r.data.products.map((x) => (
            <ProductCard key={x.id} p={x} />
          ))}
        </div>
      )}
    </div>
  );
}
