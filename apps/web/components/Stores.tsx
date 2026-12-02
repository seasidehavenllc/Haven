"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { Icon } from "./icons";
import { Avatar, compact } from "./layout";
import { SellerBadge } from "./PostCard";

export type Store = {
  sellerId: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  owner: { id: string; handle: string; displayName: string; avatarUrl: string | null; bio: string | null };
  location: string | null;
  rating: number | null;
  reviewCount: number;
  followers: number;
  products: number;
  liveStreamId: string | null;
  followedByMe: boolean;
  isMe: boolean;
};

/** Loads the store directory a page at a time, with Follow updating the list in place (same as the app). */
export function useStores(sort: "default" | "popular", limit = 24) {
  const { me } = useMe();
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);
  const req = useRef(0);
  const load = useCallback(
    async (offset = 0) => {
      const n = ++req.current;
      setLoading(true);
      try {
        const r = await api<{ stores: Store[]; next: number | null }>(`/stores?sort=${sort}&offset=${offset}&limit=${limit}`);
        if (n !== req.current) return;
        setStores((cur) => (offset ? [...cur, ...r.stores.filter((s) => !cur.some((x) => x.sellerId === s.sellerId))] : r.stores));
        setNext(r.next);
        setError(null);
      } catch (e) {
        if (n === req.current) setError(e);
      } finally {
        if (n === req.current) setLoading(false);
      }
    },
    [sort, limit],
  );
  useEffect(() => {
    load();
  }, [load]);
  const follow = async (s: Store) => {
    if (!me) return router.push("/login");
    const on = !s.followedByMe;
    const set = (v: boolean) => setStores((cur) => cur.map((x) => (x.sellerId === s.sellerId ? { ...x, followedByMe: v, followers: Math.max(0, x.followers + (v === x.followedByMe ? 0 : v ? 1 : -1)) } : x)));
    set(on);
    try {
      await api(`/users/${s.owner.id}/follow`, { method: on ? "POST" : "DELETE" });
    } catch (e) {
      set(!on);
      setError(e);
    }
  };
  return { stores, loading, error, follow, more: next != null && !loading ? () => load(next) : null };
}

export function FollowButton({ on, onClick, small }: { on: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className={`shrink-0 rounded-full border font-bold transition ${small ? "px-3.5 py-1 text-xs" : "px-4 py-1.5 text-sm"} ${on ? "border-line bg-transparent text-ink hover:border-live/60 hover:text-live" : "border-brand bg-brand text-white hover:brightness-110"}`}
    >
      {on ? "Following" : "Follow"}
    </button>
  );
}

function Stars({ rating, count }: { rating: number | null; count: number }) {
  if (rating == null) return <span className="text-muted">New shop</span>;
  return (
    <span className="flex items-center gap-1">
      <Icon name="star" size={13} className="fill-warn text-warn" />
      <b>{rating.toFixed(1)}</b>
      <span className="text-muted">({compact(count)})</span>
    </span>
  );
}

/** Store card for the Stores tab: banner, shop logo, name, where it ships from, rating and counts. */
export function StoreCard({ s, onFollow }: { s: Store; onFollow: () => void }) {
  return (
    <Link href={`/store/${s.slug}`} className="panel group block overflow-hidden transition hover:border-brand/50">
      <div className="relative h-28 bg-gradient-to-br from-brand/40 via-card to-stage">
        {s.bannerUrl && <img src={s.bannerUrl} alt="" className="h-full w-full object-cover opacity-80 transition group-hover:opacity-100" />}
        {s.liveStreamId && <span className="chip absolute right-3 top-3 bg-live text-white">● Live</span>}
      </div>
      <div className="px-4 pb-4">
        <div className="relative -mt-8 flex items-end justify-between gap-3">
          <span className="rounded-2xl border-4 border-card bg-card">
            {s.logoUrl ? <img src={s.logoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <Avatar src={s.owner.avatarUrl} name={s.name} size={56} />}
          </span>
          {!s.isMe && <FollowButton on={s.followedByMe} onClick={onFollow} small />}
        </div>
        <div className="mt-2 flex items-center gap-1">
          <span className="truncate font-display text-base font-bold">{s.name}</span>
          <SellerBadge />
        </div>
        <div className="truncate text-sm text-muted">
          @{s.owner.handle}
          {s.location && ` · ${s.location}`}
        </div>
        {s.description && <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{s.description}</p>}
        <div className="mt-3 flex items-center gap-4 border-t border-line pt-3 text-xs">
          <Stars rating={s.rating} count={s.reviewCount} />
          <span>
            <b>{compact(s.followers)}</b> <span className="text-muted">followers</span>
          </span>
          <span>
            <b>{compact(s.products)}</b> <span className="text-muted">items</span>
          </span>
        </div>
      </div>
    </Link>
  );
}

/** Seller row for the Sellers tab: photo (red ring while live), name, @handle and location, counts, Follow. */
export function SellerRow({ s, onFollow }: { s: Store; onFollow: () => void }) {
  return (
    <Link href={`/u/${s.owner.handle}`} className="flex min-w-0 items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-card">
      <span className="relative">
        <Avatar src={s.owner.avatarUrl} name={s.owner.displayName} size={52} ring={s.liveStreamId ? "live" : undefined} />
        {s.liveStreamId && <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded bg-live px-1 text-[9px] font-extrabold text-white ring-2 ring-paper">LIVE</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate font-bold">{s.owner.displayName}</span>
          <SellerBadge />
        </span>
        <span className="block truncate text-sm text-muted">
          @{s.owner.handle}
          {s.location && ` · ${s.location}`}
        </span>
        <span className="mt-0.5 flex gap-3 overflow-hidden whitespace-nowrap text-xs text-muted">
          <span>
            <b className="text-ink">{compact(s.followers)}</b> followers
          </span>
          <span>
            <b className="text-ink">{compact(s.products)}</b> items
          </span>
          {s.rating != null && (
            <span>
              <b className="text-ink">{s.rating.toFixed(1)}</b> ★
            </span>
          )}
        </span>
      </span>
      {!s.isMe && <FollowButton on={s.followedByMe} onClick={onFollow} />}
    </Link>
  );
}
