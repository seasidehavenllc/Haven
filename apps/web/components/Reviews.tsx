"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { SafetyMenu } from "@/components/Safety";
import { ErrorNote, Spinner } from "@/components/ui";

export type RatingSummary = { average: number | null; count: number; breakdown?: Record<string, number> };
type Review = {
  id: string;
  rating: number;
  body: string;
  sellerReply: string | null;
  createdAt: string;
  user: { handle: string; displayName: string; avatarUrl: string | null };
  product: { id: string; title: string };
};

export function Stars({ value, className = "" }: { value: number; className?: string }) {
  const full = Math.round(value);
  return (
    <span className={`tracking-tight text-warn ${className}`} aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {"★".repeat(full)}
      <span className="text-line">{"★".repeat(5 - full)}</span>
    </span>
  );
}

/** "★ 4.8 (120 reviews)" or nothing when there are none. */
export function RatingBadge({ r, className = "" }: { r?: RatingSummary | null; className?: string }) {
  if (!r?.count || r.average == null) return null;
  return (
    <span className={className}>
      <span className="text-warn">★</span> {r.average.toFixed(1)} <span className="text-muted">({r.count} {r.count === 1 ? "review" : "reviews"})</span>
    </span>
  );
}

/**
 * Summary with a star breakdown, then the reviews themselves. `path` is a reviews endpoint
 * (/products/:id/reviews, /users/:handle/reviews or /seller/reviews). The seller can answer.
 */
export function ReviewList({ path, sellerId, showProduct = false, empty = "No reviews yet. Only buyers who purchased can review." }: { path: string; sellerId?: string; showProduct?: boolean; empty?: string }) {
  const { me } = useMe();
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [stars, setStars] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const canReply = !!sellerId && me?.seller?.id === sellerId;

  async function load(page: number, filter = stars) {
    setBusy(true);
    try {
      const r = await api(`${path}?page=${page}${filter ? `&stars=${filter}` : ""}`);
      setSummary(r.summary);
      setReviews((prev) => (page === 0 ? r.reviews : [...prev, ...r.reviews]));
      setNext(r.next?.page ?? null);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load(0, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const filter = (n: number | null) => {
    setStars(n);
    load(0, n);
  };

  if (!summary) return busy ? <Spinner /> : <ErrorNote error={err} />;
  return (
    <div className="space-y-4">
      {summary.count > 0 ? (
        <div className="panel flex flex-wrap items-center gap-6 p-4">
          <div className="text-center">
            <div className="font-display text-4xl font-bold">{summary.average?.toFixed(1)}</div>
            <Stars value={summary.average ?? 0} />
            <div className="text-xs text-muted">
              {summary.count} {summary.count === 1 ? "review" : "reviews"}
            </div>
          </div>
          <div className="min-w-48 flex-1 space-y-1">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = summary.breakdown?.[n] ?? 0;
              return (
                <button key={n} type="button" onClick={() => filter(stars === n ? null : n)} disabled={!c} className={`flex w-full items-center gap-2 text-xs ${stars === n ? "font-bold" : ""}`}>
                  <span className="w-6">{n}★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full bg-warn" style={{ width: `${(c / summary.count) * 100}%` }} />
                  </span>
                  <span className="w-8 text-right text-muted">{c}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
      {stars && (
        <button type="button" className="text-xs underline" onClick={() => filter(null)}>
          Showing {stars}★ only · show all
        </button>
      )}
      {reviews.map((r) => (
        <ReviewCard key={r.id} r={r} showProduct={showProduct} canReply={canReply} canReport={!!me && me.user.handle !== r.user.handle} onChange={(x) => setReviews((all) => all.map((y) => (y.id === x.id ? x : y)))} />
      ))}
      {next != null && reviews.length > 0 && (
        <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => load(next)}>
          {busy ? "Loading…" : "More reviews"}
        </button>
      )}
      <ErrorNote error={err} />
    </div>
  );
}

function ReviewCard({ r, showProduct, canReply, canReport, onChange }: { r: Review; showProduct: boolean; canReply: boolean; canReport: boolean; onChange: (r: Review) => void }) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState(r.sellerReply ?? "");
  const [err, setErr] = useState<any>(null);
  async function saveReply() {
    setErr(null);
    try {
      onChange(await api(`/seller/reviews/${r.id}/reply`, { body: { body: text } }));
      setReplying(false);
    } catch (e) {
      setErr(e);
    }
  }
  return (
    <div className="panel p-4 text-sm">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Stars value={r.rating} />{" "}
          <Link href={`/u/${r.user.handle}`} className="font-semibold">
            {r.user.displayName}
          </Link>{" "}
          <span className="text-xs text-muted">· verified purchase · {new Date(r.createdAt).toLocaleDateString()}</span>
          {showProduct && (
            <Link href={`/p/${r.product.id}`} className="block truncate text-xs text-muted underline">
              {r.product.title}
            </Link>
          )}
        </div>
        {canReport && <SafetyMenu target="review" targetId={r.id} what="this review" />}
      </div>
      {r.body && <p className="mt-1 whitespace-pre-line">{r.body}</p>}
      {r.sellerReply && !replying && (
        <div className="mt-3 rounded-xl bg-line/40 p-3">
          <div className="text-xs font-semibold">Seller's answer</div>
          <p className="whitespace-pre-line">{r.sellerReply}</p>
        </div>
      )}
      {canReply && !replying && (
        <button type="button" className="mt-2 text-xs font-semibold text-brand" onClick={() => setReplying(true)}>
          {r.sellerReply ? "Edit your answer" : "Answer publicly"}
        </button>
      )}
      {replying && (
        <div className="mt-3 space-y-2">
          <textarea className="input min-h-20 w-full" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Thank the buyer or explain what you'll do. Everyone can see this." />
          <div className="flex gap-2">
            <button type="button" className="btn-primary" onClick={saveReply}>
              {text.trim() ? "Post answer" : "Remove answer"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setReplying(false)}>
              Cancel
            </button>
          </div>
          <ErrorNote error={err} />
        </div>
      )}
    </div>
  );
}

/** On the buyer's orders page: rate one line of a shipped order, or edit/delete that rating. */
export function ReviewForm({ itemId, existing, onSaved }: { itemId: string; existing?: { id: string; rating: number; body: string; sellerReply?: string | null } | null; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setOpen(false);
      onSaved();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return existing ? (
      <button type="button" className="text-xs" onClick={() => setOpen(true)}>
        <Stars value={existing.rating} /> <span className="font-semibold text-brand">Edit review</span>
      </button>
    ) : (
      <button type="button" className="text-xs font-semibold text-brand" onClick={() => setOpen(true)}>
        ☆ Rate this item
      </button>
    );
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-line/40 p-3 text-ink">
      <div className="flex gap-1 text-2xl" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)} className={(hover || rating) >= n ? "text-warn" : "text-line"}>
            ★
          </button>
        ))}
      </div>
      <textarea className="input min-h-20 w-full" maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="How was the item and the seller? (optional)" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={!rating || busy} onClick={() => run(() => api("/reviews", { body: { orderItemId: itemId, rating, body } }))}>
          {existing ? "Save review" : "Post review"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
        {existing && (
          <button type="button" className="ml-auto text-xs text-live" disabled={busy} onClick={() => run(() => api(`/reviews/${existing.id}`, { method: "DELETE" }))}>
            Delete review
          </button>
        )}
      </div>
      <ErrorNote error={err} />
    </div>
  );
}
