"use client";
import Link from "next/link";

/** A show tile: cover, LIVE or start time, AI host badge when there is one, viewers, title and shop. */
export function StreamCard({ s }: { s: any }) {
  const img = s.products?.[0]?.product?.media?.[0]?.url;
  const live = s.status === "LIVE" || s.status === "PAUSED";
  const ai = s.mode === "AI_HOST" ? "AI host" : s.mode === "HUMAN_AI_COHOST" ? "+ AI" : null;
  return (
    <Link href={`/live/${s.id}`} className="group block min-w-0">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-gradient-to-br from-brand/30 via-card to-stage">
        {img && <img src={img} alt="" className="h-full w-full object-cover opacity-85 transition group-hover:scale-[1.03] group-hover:opacity-100" />}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-2">
          {live ? (
            <span className="chip whitespace-nowrap bg-live text-white">● Live</span>
          ) : (
            <span className="chip whitespace-nowrap bg-black/70 text-white backdrop-blur">{s.scheduledFor ? new Date(s.scheduledFor).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "Soon"}</span>
          )}
          {ai && <span className="chip whitespace-nowrap bg-ai text-white">{ai}</span>}
        </div>
        {live && <span className="chip absolute bottom-2 left-2 whitespace-nowrap bg-black/60 text-white backdrop-blur">{s.viewers ?? 0} watching</span>}
      </div>
      <div className="mt-2 truncate text-sm font-semibold">{s.title}</div>
      <div className="truncate text-xs text-muted">{s.seller?.businessName}</div>
    </Link>
  );
}
