"use client";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** Round profile photo, or the first letter of the name when there's no photo. */
export function Avatar({ src, name, size = 36, ring }: { src?: string | null; name?: string | null; size?: number; ring?: "live" | "brand" }) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-line font-bold text-muted ${ring === "live" ? "ring-2 ring-live ring-offset-2 ring-offset-paper" : ring === "brand" ? "ring-2 ring-brand ring-offset-2 ring-offset-paper" : ""}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : (name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Every page opens the same way: a title, an optional line under it, and its main actions on the right (below on phones). */
export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-brand-light">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export type NavItem = { key: string; label: string; icon?: IconName; href?: string; badge?: ReactNode };

/**
 * Section navigation for areas with many pages (seller studio, admin, settings).
 * Desktop: a sticky list down the left. Phones: one row of pills that scrolls sideways, never wrapping
 * onto several lines, with the current one kept in view.
 */
export function SectionLayout({ items, active, onSelect, header, children }: { items: NavItem[]; active: string; onSelect?: (key: string) => void; header?: ReactNode; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>("[data-active='true']");
    const box = strip.current;
    if (el && box) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [active]);
  const item = (i: NavItem, mobile: boolean) => {
    const on = i.key === active;
    const cls = mobile
      ? `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${on ? "border-brand bg-brand text-brand-ink" : "border-line bg-card text-muted hover:text-ink"}`
      : `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${on ? "bg-brand/15 text-ink ring-1 ring-inset ring-brand/40" : "text-muted hover:bg-card hover:text-ink"}`;
    const body = (
      <>
        {i.icon && <Icon name={i.icon} size={mobile ? 15 : 18} className={on ? "text-brand-light" : ""} />}
        <span className="truncate">{i.label}</span>
        {i.badge != null && <span className="ml-auto rounded-full bg-live px-1.5 text-[11px] font-bold text-white">{i.badge}</span>}
      </>
    );
    return i.href ? (
      <Link key={i.key} href={i.href} className={cls} data-active={on} aria-current={on ? "page" : undefined}>
        {body}
      </Link>
    ) : (
      <button key={i.key} type="button" onClick={() => onSelect?.(i.key)} className={cls} data-active={on} aria-current={on ? "page" : undefined}>
        {body}
      </button>
    );
  };
  return (
    <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-4">
          {header}
          <nav className="space-y-0.5">{items.map((i) => item(i, false))}</nav>
        </div>
      </aside>
      <div className="lg:hidden">
        {header && <div className="mb-3">{header}</div>}
        <div ref={strip} className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6">
          {items.map((i) => item(i, true))}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The app's underlined tab strip (Home's Lives / Stores / Sellers ...). Scrolls sideways on phones. */
export function TopTabs<K extends string>({ tabs, active, onSelect, className = "" }: { tabs: { key: K; label: string }[]; active: K; onSelect: (k: K) => void; className?: string }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>("[aria-selected='true']");
    const box = strip.current;
    if (el && box) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [active]);
  return (
    <div ref={strip} role="tablist" className={`flex gap-1 overflow-x-auto border-b border-line ${className}`}>
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(t.key)}
            className={`relative shrink-0 whitespace-nowrap px-3 pb-3 pt-2 text-[15px] transition sm:px-4 ${on ? "font-bold text-ink" : "font-semibold text-muted hover:text-ink"}`}
          >
            {t.label}
            <span className={`absolute inset-x-2 bottom-0 h-[3px] rounded-full ${on ? "bg-brand-light" : "bg-transparent"}`} />
          </button>
        );
      })}
    </div>
  );
}

/** A heading row for a block of content, with an optional link on the right. */
export function SectionTitle({ children, href, linkLabel = "See all", dot }: { children: ReactNode; href?: string; linkLabel?: string; dot?: boolean }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold sm:text-xl">
        {dot && <span className="h-2 w-2 rounded-full bg-live" />}
        {children}
      </h2>
      {href && (
        <Link href={href} className="flex shrink-0 items-center gap-0.5 text-sm font-semibold text-brand-light hover:underline">
          {linkLabel}
          <Icon name="chevron" size={16} />
        </Link>
      )}
    </div>
  );
}

export const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K` : String(n));
