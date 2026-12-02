"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Money } from "./ui";
import { Icon } from "./icons";
import { Avatar, compact } from "./layout";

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

/** "now", "5m", "3h", "2d", then the date. */
export function ago(d: string) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(d).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function SellerBadge() {
  return (
    <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand text-white" title="Seller" aria-label="Seller">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m5 12 5 5L20 7" />
      </svg>
    </span>
  );
}

/** A post in the Home feed or on a profile, laid out like the app's (and X's): photo, name, text, attachments, actions. */
export function PostCard({ post, signedIn }: { post: Post; signedIn: boolean }) {
  const shown = post.repostOf ?? post;
  const [liked, setLiked] = useState(shown.likedByMe);
  const [likes, setLikes] = useState(shown.likeCount);
  const like = async () => {
    if (!signedIn) return void (window.location.href = "/login");
    const on = !liked;
    setLiked(on);
    setLikes((n) => Math.max(0, n + (on ? 1 : -1)));
    try {
      await api(`/posts/${shown.id}/like`, { method: on ? "POST" : "DELETE" });
    } catch {
      setLiked(!on);
      setLikes((n) => Math.max(0, n + (on ? -1 : 1)));
    }
  };
  const a = shown.author;
  return (
    <article className="border-b border-line px-1 py-4 sm:px-4">
      {post.repostOf && (
        <div className="mb-1 ml-12 flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Icon name="repost" size={14} /> {post.author.displayName} reposted
        </div>
      )}
      <div className="flex gap-3">
        <Link href={`/u/${a.handle}`} className="shrink-0">
          <Avatar src={a.avatarUrl} name={a.displayName} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1 text-[15px]">
            <Link href={`/u/${a.handle}`} className="truncate font-bold hover:underline">
              {a.displayName}
            </Link>
            {a.isSeller && <SellerBadge />}
            <span className="truncate text-muted">@{a.handle}</span>
            <span className="shrink-0 text-muted">· {ago(shown.createdAt)}</span>
          </div>
          {shown.replyTo && <div className="text-sm text-muted">Replying to <Link href={`/u/${shown.replyTo.handle}`} className="text-brand-light">@{shown.replyTo.handle}</Link></div>}
          {shown.body && <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{shown.body}</p>}
          {shown.imageUrl && <img src={shown.imageUrl} alt="" className="mt-3 max-h-[480px] w-full rounded-2xl border border-line object-cover" />}
          {shown.product && (
            <Link href={`/p/${shown.product.id}`} className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-card p-2.5 hover:border-brand/50">
              <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-line">{shown.product.imageUrl && <img src={shown.product.imageUrl} alt="" className="h-full w-full object-cover" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{shown.product.title}</span>
                <span className="text-sm text-muted">{shown.product.priceCents != null && <Money cents={shown.product.priceCents} />}{!shown.product.inStock && " · Sold out"}</span>
              </span>
              <span className="btn-primary shrink-0 px-3 py-1.5 text-xs">Shop</span>
            </Link>
          )}
          {shown.stream && (
            <Link href={`/live/${shown.stream.id}`} className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-card p-3 hover:border-live/50">
              <span className={`chip ${shown.stream.status === "LIVE" ? "bg-live text-white" : "bg-line text-ink"}`}>{shown.stream.status === "LIVE" ? "Live" : "Show"}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{shown.stream.title}</span>
              <Icon name="chevron" size={18} className="text-muted" />
            </Link>
          )}
          <div className="mt-3 flex max-w-sm items-center justify-between text-sm text-muted">
            <span className="flex items-center gap-1.5"><Icon name="chat" size={18} />{shown.replyCount ? compact(shown.replyCount) : ""}</span>
            <span className={`flex items-center gap-1.5 ${post.repostedByMe ? "text-ok" : ""}`}><Icon name="repost" size={18} />{shown.repostCount ? compact(shown.repostCount) : ""}</span>
            <button onClick={like} className={`flex items-center gap-1.5 hover:text-live ${liked ? "text-live" : ""}`} aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"}>
              <Icon name="heart" size={18} className={liked ? "fill-current" : ""} />
              {likes ? compact(likes) : ""}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
