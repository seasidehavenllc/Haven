"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApi, useMe, type Me } from "@/lib/hooks";
import { api, clearTokens } from "@/lib/api";
import { HavenMark } from "./HavenMark";
import { NotificationBell } from "./NotificationBell";
import { Icon, type IconName } from "./icons";
import { Avatar } from "./layout";

/**
 * Haven's site navigation, laid out like the iPhone app.
 * Desktop: one header with the main sections, search, Create, cart, bell and your photo (account menu).
 * Phones: a slim header (your photo opens the side menu, the Haven mark, search, cart, bell) and the app's
 * bottom tab bar: Home, Live, a raised + (create), Dashboard or Orders, and Profile.
 */
export function Nav() {
  const { me, ready } = useMe();
  const router = useRouter();
  const path = usePathname();
  // First visit to the home page while signed out: greet with the welcome / sign-in screen.
  useEffect(() => {
    if (!ready || me || path !== "/" || process.env.NEXT_PUBLIC_DEMO === "1") return;
    try {
      if (localStorage.getItem("haven.welcomed")) return;
    } catch {
      return;
    }
    router.replace("/login");
  }, [ready, me, path]);
  const [drawer, setDrawer] = useState(false);
  const [create, setCreate] = useState(false);
  useEffect(() => {
    setDrawer(false);
    setCreate(false);
  }, [path]);
  const cart = useApi<{ items: { quantity: number }[] }>(me ? "/cart" : null, [me?.user.id, path]);
  const cartCount = cart.data?.items?.reduce((n, i) => n + i.quantity, 0) ?? 0;

  const signOut = async () => {
    setDrawer(false);
    await api("/auth/logout", { body: {} }).catch(() => {});
    clearTokens();
    router.push("/");
  };

  // The sign-in and welcome screens stand alone, like the app's.
  const bare = path === "/login" || path === "/register";

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-xl">
        {/* Desktop */}
        <div className="mx-auto hidden h-16 max-w-7xl items-center gap-6 px-6 lg:flex">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-display text-xl font-bold" aria-label="Haven home">
            <HavenMark size={28} className="text-white" />
            Haven
          </Link>
          {!bare && (
            <nav className="flex items-center gap-1 text-sm font-semibold">
              {MAIN.map((m) => (
                <TopLink key={m.href} href={m.href} active={isActive(path, m.href)}>
                  {m.label}
                </TopLink>
              ))}
            </nav>
          )}
          {!bare && <SearchBox className="ml-auto w-full max-w-xs lg:max-w-sm" />}
          <div className={`flex shrink-0 items-center gap-1 ${bare ? "ml-auto" : ""}`}>
            {me ? (
              <>
                <CreateMenu me={me} variant="desktop" />
                <IconLink href="/cart" icon="cart" label="Cart" count={cartCount} />
                <NotificationBell className="grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-card" />
                <AccountMenu me={me} onSignOut={signOut} />
              </>
            ) : (
              ready && (
                <>
                  <Link href="/login" className="btn-ghost">
                    Sign in
                  </Link>
                  <Link href="/register" className="btn-primary">
                    Join Haven
                  </Link>
                </>
              )
            )}
          </div>
        </div>

        {/* Phones */}
        <div className="grid h-14 grid-cols-[1fr_auto_1fr] items-center px-3 lg:hidden">
          <div className="flex items-center">
            {me ? (
              <button onClick={() => setDrawer(true)} aria-label="Open menu" className="rounded-full p-0.5">
                <Avatar src={me.user.avatarUrl} name={me.user.displayName} size={32} />
              </button>
            ) : (
              <button onClick={() => setDrawer(true)} aria-label="Open menu" className="grid h-10 w-10 place-items-center rounded-full hover:bg-card">
                <Icon name="menu" size={22} />
              </button>
            )}
          </div>
          <Link href="/" aria-label="Haven home" className="justify-self-center">
            <HavenMark size={30} className="text-white" />
          </Link>
          <div className="flex items-center justify-end">
            {!bare && <IconLink href="/search" icon="search" label="Search" />}
            {me ? (
              <>
                <IconLink href="/cart" icon="cart" label="Cart" count={cartCount} />
                <NotificationBell className="grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-card" />
              </>
            ) : (
              ready &&
              !bare && (
                <Link href="/login" className="ml-1 rounded-full bg-brand px-3.5 py-1.5 text-sm font-bold text-brand-ink">
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>
      </header>

      {!bare && <BottomTabs me={me} path={path} onCreate={() => setCreate(true)} />}
      {create && <CreateSheet me={me} onClose={() => setCreate(false)} />}
      {drawer && <Drawer me={me} onClose={() => setDrawer(false)} onSignOut={signOut} />}
    </>
  );
}

const MAIN = [
  { href: "/", label: "Home" },
  { href: "/live", label: "Live" },
  { href: "/videos", label: "Videos" },
  { href: "/auctions", label: "Auctions" },
  { href: "/search", label: "Shop" },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

function TopLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link href={href} className={`relative rounded-full px-3 py-2 transition ${active ? "text-ink" : "text-muted hover:text-ink"}`} aria-current={active ? "page" : undefined}>
      {children}
      {active && <span className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-brand-light" />}
    </Link>
  );
}

function IconLink({ href, icon, label, count }: { href: string; icon: IconName; label: string; count?: number }) {
  return (
    <Link href={href} aria-label={count ? `${label}, ${count} items` : label} className="relative grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-card">
      <Icon name={icon} size={21} />
      {!!count && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}

function SearchBox({ className = "", autoFocus }: { className?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className={`relative ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <Icon name="search" size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input className="input h-10 rounded-full pl-10" placeholder="Search products, people, shops" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" autoFocus={autoFocus} />
    </form>
  );
}

/** What the + offers: sellers can go live, list and post; everyone else can post a video or apply to sell. */
function createItems(me: Me | null): { href: string; icon: IconName; label: string; sub: string }[] {
  if (!me) return [{ href: "/login?next=/sell", icon: "store", label: "Start selling", sub: "Sign in to apply for a Haven shop" }];
  if (me.canSell)
    return [
      { href: "/seller/streams", icon: "live", label: "Go live", sub: "Start or schedule a live show" },
      { href: "/seller/scan", icon: "camera", label: "Scan to sell", sub: "Snap a photo, AI writes the listing" },
      { href: "/seller/products", icon: "tag", label: "List a product", sub: "Add or edit products by hand" },
      { href: "/videos/new", icon: "video", label: "Post a video", sub: "Shoppable clip for your followers" },
    ];
  return [
    { href: "/videos/new", icon: "video", label: "Post a video", sub: "Share a clip with your followers" },
    { href: "/sell", icon: "store", label: "Become a seller", sub: "Open your own Haven shop" },
  ];
}

function CreateMenu({ me, variant }: { me: Me; variant: "desktop" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div ref={ref} className="relative mr-1">
      <button onClick={() => setOpen((o) => !o)} className="btn-primary h-10 px-4" aria-expanded={open} data-variant={variant}>
        <Icon name="plus" size={18} strokeWidth={2.4} />
        {me.canSell ? "Create" : "Sell"}
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 w-72 p-2 shadow-2xl shadow-black/50" onClick={() => setOpen(false)}>
          {createItems(me).map((i) => (
            <MenuRow key={i.href} {...i} />
          ))}
        </div>
      )}
    </div>
  );
}

function MenuRow({ href, icon, label, sub, onClick }: { href?: string; icon: IconName; label: string; sub?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-line/70 text-brand-light">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{label}</span>
        {sub && <span className="block truncate text-xs text-muted">{sub}</span>}
      </span>
    </>
  );
  const cls = "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-line/60";
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button className={cls} onClick={onClick}>
      {body}
    </button>
  );
}

/** Account links, shared by the desktop account menu and the phone side menu. */
function accountLinks(me: Me | null): { href: string; icon: IconName; label: string }[] {
  if (!me)
    return [
      { href: "/live", icon: "live", label: "Live shows" },
      { href: "/videos", icon: "video", label: "Videos" },
      { href: "/auctions", icon: "gavel", label: "Auctions" },
      { href: "/search", icon: "store", label: "Shop" },
      { href: "/assistant", icon: "sparkle", label: "Ask AI" },
      { href: "/sell", icon: "tag", label: "Sell on Haven" },
    ];
  return [
    { href: `/u/${me.user.handle}`, icon: "user", label: "Profile" },
    ...(me.canSell ? [{ href: "/seller", icon: "grid" as IconName, label: "Seller dashboard" }] : [{ href: "/sell", icon: "store" as IconName, label: "Become a seller" }]),
    { href: "/orders", icon: "receipt", label: "Orders" },
    { href: "/cart", icon: "cart", label: "Cart" },
    { href: "/notifications", icon: "bell", label: "Notifications" },
    { href: "/assistant", icon: "sparkle", label: "Ask AI" },
    ...(me.user.staffRole ? [{ href: "/admin", icon: "shield" as IconName, label: "Admin" }] : []),
    { href: "/settings/account", icon: "settings", label: "Settings" },
  ];
}

function AccountMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div ref={ref} className="relative ml-1">
      <button onClick={() => setOpen((o) => !o)} aria-label="Account menu" aria-expanded={open} className="rounded-full p-0.5 ring-brand/60 hover:ring-2">
        <Avatar src={me.user.avatarUrl} name={me.user.displayName} size={34} />
      </button>
      {open && (
        <div className="panel absolute right-0 top-12 w-72 p-2 shadow-2xl shadow-black/50" onClick={() => setOpen(false)}>
          <Link href={`/u/${me.user.handle}`} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-line/60">
            <Avatar src={me.user.avatarUrl} name={me.user.displayName} size={40} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{me.user.displayName}</span>
              <span className="block truncate text-xs text-muted">@{me.user.handle}</span>
            </span>
          </Link>
          <div className="my-1 h-px bg-line" />
          {accountLinks(me)
            .filter((l) => l.href !== `/u/${me.user.handle}` && l.href !== "/cart" && l.href !== "/notifications")
            .map((l) => (
              <MenuRow key={l.href} {...l} />
            ))}
          <div className="my-1 h-px bg-line" />
          <MenuRow icon="logout" label="Sign out" onClick={onSignOut} />
        </div>
      )}
    </div>
  );
}

/** Phone side menu, opened from your photo at the top left (same as the app). */
function Drawer({ me, onClose, onSignOut }: { me: Me | null; onClose: () => void; onSignOut: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button className="absolute inset-0 bg-black/60" aria-label="Close menu" onClick={onClose} />
      <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col overflow-y-auto border-r border-line bg-paper px-4 pb-8 pt-5">
        <div className="mb-4 flex items-start justify-between">
          {me ? (
            <Link href={`/u/${me.user.handle}`} className="min-w-0">
              <Avatar src={me.user.avatarUrl} name={me.user.displayName} size={48} />
              <div className="mt-2 truncate text-lg font-bold">{me.user.displayName}</div>
              <div className="truncate text-sm text-muted">@{me.user.handle}</div>
            </Link>
          ) : (
            <div className="flex items-center gap-2 font-display text-xl font-bold">
              <HavenMark size={28} className="text-white" />
              Haven
            </div>
          )}
          <button onClick={onClose} aria-label="Close menu" className="grid h-9 w-9 place-items-center rounded-full hover:bg-card">
            <Icon name="close" size={20} />
          </button>
        </div>
        <nav className="space-y-0.5">
          {accountLinks(me).map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center gap-4 rounded-xl px-2 py-3 text-[17px] font-semibold hover:bg-card">
              <Icon name={l.icon} size={22} className="text-muted" />
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          {me ? (
            <button onClick={onSignOut} className="flex items-center gap-4 px-2 py-2 font-semibold text-muted">
              <Icon name="logout" size={20} />
              Sign out
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link href="/login" className="btn-ghost">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary">
                Join
              </Link>
            </div>
          )}
          <div className="flex gap-4 px-2 text-xs text-muted">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/support">Help</Link>
            <span>© {new Date().getFullYear()} Seaside Haven LLC</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Phones: the app's tab bar, pinned to the bottom of the screen. */
function BottomTabs({ me, path, onCreate }: { me: Me | null; path: string; onCreate: () => void }) {
  const fourth = me?.canSell ? { href: "/seller", icon: "grid" as IconName, label: "Dashboard" } : { href: "/orders", icon: "receipt" as IconName, label: "Orders" };
  const tabs = [
    { href: "/", icon: "home" as IconName, label: "Home" },
    { href: "/live", icon: "live" as IconName, label: "Live" },
    null,
    fourth,
    { href: me ? `/u/${me.user.handle}` : "/login", icon: "user" as IconName, label: "Profile" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Main">
      <div className="grid h-16 grid-cols-5 items-center">
        {tabs.map((t, i) =>
          t ? (
            <Link key={t.href} href={t.href} className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${isActive(path, t.href) ? "text-ink" : "text-muted"}`} aria-current={isActive(path, t.href) ? "page" : undefined}>
              <Icon name={t.icon} size={24} strokeWidth={isActive(path, t.href) ? 2.3 : 1.8} />
              {t.label}
            </Link>
          ) : (
            <div key={i} className="flex justify-center">
              <button onClick={onCreate} aria-label="Create" className="-mt-5 grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-[0_8px_24px_rgba(20,154,184,0.5)] ring-4 ring-paper active:scale-95">
                <Icon name="plus" size={28} strokeWidth={2.6} />
              </button>
            </div>
          ),
        )}
      </div>
    </nav>
  );
}

function CreateSheet({ me, onClose }: { me: Me | null; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Create">
      <button className="absolute inset-0 bg-black/60" aria-label="Close" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-line bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-3">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <div className="mb-2 px-2 font-display text-lg font-bold">Create</div>
        {createItems(me).map((i) => (
          <MenuRow key={i.href} {...i} />
        ))}
      </div>
    </div>
  );
}

function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fn();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, fn]);
}
