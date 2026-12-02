"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { Empty, ErrorNote, Loading, Money, ProductCard } from "@/components/ui";
import { StreamCard } from "@/components/StreamCard";
import { VideoTile } from "@/components/VideoCard";
import { Countdown } from "@/components/Countdown";
import { PostCard, type Post } from "@/components/PostCard";
import { SellerRow, StoreCard, useStores } from "@/components/Stores";
import { Avatar, SectionTitle, TopTabs } from "@/components/layout";
import { Icon } from "@/components/icons";

const TABS = [
  { key: "lives", label: "Lives" },
  { key: "stores", label: "Stores" },
  { key: "sellers", label: "Sellers" },
  { key: "following", label: "Following" },
  { key: "shop", label: "Shop" },
  { key: "foryou", label: "For You" },
] as const;
type Key = (typeof TABS)[number]["key"];

/**
 * Home, laid out like the app's: one strip of tabs (Lives, Stores, Sellers, Following, Shop, For You).
 * The tab is kept in the address (?tab=stores) so links and the back button land on the same tab.
 */
export default function HomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Home />
    </Suspense>
  );
}

function Home() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { me, ready } = useMe();
  const raw = sp.get("tab");
  const tab: Key = TABS.some((t) => t.key === raw) ? (raw as Key) : "lives";
  const select = (k: Key) => router.replace(k === "lives" ? path : `${path}?tab=${k}`, { scroll: false });
  return (
    <div>
      {ready && !me && <Welcome />}
      <div className="sticky top-14 z-30 -mx-4 bg-paper/90 px-2 backdrop-blur-xl md:-mx-6 md:px-4 lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <TopTabs tabs={[...TABS]} active={tab} onSelect={select} />
      </div>
      <div className="pt-5">
        {tab === "lives" && <Lives />}
        {tab === "stores" && <Stores />}
        {tab === "sellers" && <Sellers />}
        {(tab === "following" || tab === "foryou") && <Feed key={tab} tab={tab} signedIn={!!me} />}
        {tab === "shop" && <Shop />}
      </div>
    </div>
  );
}

/** Signed-out visitors get one short pitch above the tabs. */
function Welcome() {
  return (
    <section className="relative mb-6 overflow-hidden rounded-3xl border border-line bg-stage bg-[radial-gradient(700px_320px_at_20%_0%,rgba(20,154,184,0.35),transparent_70%)] p-6 md:p-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold leading-tight md:text-5xl">
          Shop it live. <span className="bg-gradient-to-r from-ink via-brand-light to-brand bg-clip-text text-transparent">Sell it with a photo.</span>
        </h1>
        <p className="mt-3 text-sm text-muted md:text-base">Live shows, auctions and real stores in one place. Sellers go live themselves, with an AI co-host, or let an AI salesperson run the show.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/register" className="btn-primary">
            Join Haven
          </Link>
          <Link href="/sell" className="btn-ghost">
            Start selling
          </Link>
        </div>
      </div>
    </section>
  );
}

const when = (iso: string | null) => {
  if (!iso) return "Soon";
  const d = new Date(iso);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return days === 0 ? `Today ${time}` : days === 1 ? `Tomorrow ${time}` : `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} ${time}`;
};

function Lives() {
  const streams = useApi<any[]>("/streams");
  const auctions = useApi<any[]>("/auctions");
  const videos = useApi<{ videos: any[] }>("/videos/feed?tab=foryou");
  const all = streams.data ?? [];
  const live = all.filter((s) => s.status !== "SCHEDULED");
  const upcoming = all.filter((s) => s.status === "SCHEDULED");
  return (
    <div className="space-y-10">
      <ErrorNote error={streams.error} />
      <section>
        <SectionTitle dot href={live.length ? "/live" : undefined} linkLabel="Watch all">
          Live now
        </SectionTitle>
        {streams.loading ? (
          <Loading />
        ) : live.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
            {live.map((s) => (
              <StreamCard key={s.id} s={s} />
            ))}
          </div>
        ) : (
          <Empty title="Nobody's live right now">Follow sellers to get a notification the moment their show starts.</Empty>
        )}
      </section>

      {!!upcoming.length && (
        <section>
          <SectionTitle href="/live">Coming up</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2">
            {upcoming.slice(0, 6).map((s) => {
              const img = s.products?.[0]?.product?.media?.[0]?.url;
              return (
                <Link key={s.id} href={`/live/${s.id}`} className="panel flex items-center gap-3 p-3 transition hover:border-brand/50">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-line">{img && <img src={img} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold uppercase tracking-wide text-brand-light">{when(s.scheduledFor)}</span>
                    <span className="block truncate font-semibold">{s.title}</span>
                    <span className="block truncate text-sm text-muted">
                      {s.seller?.businessName} · {s._count?.products ?? s.products?.length ?? 0} items
                    </span>
                  </span>
                  <Icon name="chevron" size={18} className="shrink-0 text-muted" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {!!auctions.data?.length && (
        <section>
          <SectionTitle href="/auctions">Auctions ending soon</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
            {auctions.data.slice(0, 5).map((a) => (
              <Link key={a.id} href={`/auctions/${a.id}`} className="panel block overflow-hidden transition hover:border-brand/50">
                <div className="aspect-square bg-line">{a.product.media[0] && <img src={a.product.media[0].url} alt="" className="h-full w-full object-cover" />}</div>
                <div className="space-y-0.5 p-3 text-sm">
                  <div className="truncate font-medium">{a.product.title}</div>
                  <div className="font-display text-base font-bold">
                    <Money cents={a.currentPriceCents ?? a.startingPriceCents} />
                  </div>
                  <div className="flex justify-between gap-2 text-xs text-muted">
                    <span>{a._count.bids} bids</span>
                    <Countdown to={a.endsAt} />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!!videos.data?.videos.length && (
        <section>
          <SectionTitle href="/videos" linkLabel="Watch all">
            Shoppable videos
          </SectionTitle>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
            {videos.data.videos.slice(0, 6).map((v) => (
              <VideoTile key={v.id} v={v} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Stores() {
  const [sort, setSort] = useState<"default" | "popular">("default");
  const list = useStores(sort);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Shops on Haven, from small sellers to big inventories.</p>
        <div className="flex shrink-0 rounded-full border border-line bg-card p-0.5 text-sm font-semibold">
          {(["default", "popular"] as const).map((k) => (
            <button key={k} onClick={() => setSort(k)} className={`rounded-full px-3 py-1 ${sort === k ? "bg-brand text-white" : "text-muted"}`}>
              {k === "default" ? "Newest" : "Popular"}
            </button>
          ))}
        </div>
      </div>
      <ErrorNote error={list.error} />
      {list.loading && !list.stores.length ? (
        <Loading />
      ) : list.stores.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.stores.map((s) => (
            <StoreCard key={s.sellerId} s={s} onFollow={() => list.follow(s)} />
          ))}
        </div>
      ) : (
        <Empty title="No stores yet">Approved sellers' shops show up here.</Empty>
      )}
      {list.more && (
        <div className="mt-6 text-center">
          <button className="btn-ghost" onClick={list.more}>
            Show more stores
          </button>
        </div>
      )}
    </div>
  );
}

function Sellers() {
  const list = useStores("popular");
  return (
    <div>
      <Link href="/search" className="mb-4 flex items-center gap-2.5 rounded-full border border-line bg-card px-4 py-2.5 text-sm text-muted hover:border-brand/50 md:max-w-md">
        <Icon name="search" size={17} /> Search sellers and shops
      </Link>
      <ErrorNote error={list.error} />
      {list.loading && !list.stores.length ? (
        <Loading />
      ) : list.stores.length ? (
        <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
          {list.stores.map((s) => (
            <SellerRow key={s.sellerId} s={s} onFollow={() => list.follow(s)} />
          ))}
        </div>
      ) : (
        <Empty title="No sellers yet">Approved sellers show up here.</Empty>
      )}
      {list.more && (
        <div className="mt-6 text-center">
          <button className="btn-ghost" onClick={list.more}>
            Show more sellers
          </button>
        </div>
      )}
    </div>
  );
}

type Live = { id: string; title: string; host: { handle: string; displayName: string; avatarUrl: string | null } };

/** Following (people you follow, newest first) and For You (everyone, ranked). Live sellers ride along the top. */
function Feed({ tab, signedIn }: { tab: "following" | "foryou"; signedIn: boolean }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [live, setLive] = useState<Live[]>([]);
  const [next, setNext] = useState<{ before?: string; page?: number } | null>(null);
  const [error, setError] = useState<any>(null);
  const busy = useRef(false);
  const load = useCallback(
    async (more?: { before?: string; page?: number } | null) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const qs = new URLSearchParams({ tab, ...(more?.before ? { before: more.before } : {}), ...(more?.page ? { page: String(more.page) } : {}) });
        const r = await api<{ posts: Post[]; next: typeof next; live?: Live[] }>(`/feed?${qs}`);
        setPosts((cur) => (more ? [...(cur ?? []), ...r.posts.filter((p) => !cur?.some((x) => x.id === p.id))] : r.posts));
        if (r.live) setLive(r.live);
        setNext(r.next);
        setError(null);
      } catch (e) {
        setError(e);
        setPosts((cur) => cur ?? []);
      } finally {
        busy.current = false;
      }
    },
    [tab],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (tab === "following" && !signedIn)
    return (
      <Empty title="See posts from people you follow">
        <Link href="/login" className="btn-primary mt-2">
          Sign in
        </Link>
      </Empty>
    );
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="mx-auto w-full max-w-2xl lg:mx-0">
        {!!live.length && (
          <div className="mb-2 flex gap-4 overflow-x-auto border-b border-line pb-4">
            {live.map((l) => (
              <Link key={l.id} href={`/live/${l.id}`} className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center">
                <Avatar src={l.host.avatarUrl} name={l.host.displayName} size={56} ring="live" />
                <span className="w-full truncate text-xs">{l.host.displayName}</span>
              </Link>
            ))}
          </div>
        )}
        <ErrorNote error={error} />
        {!posts ? (
          <Loading />
        ) : posts.length ? (
          <div className="border-t border-line md:rounded-2xl md:border md:bg-card/40">
            {posts.map((p) => (
              <PostCard key={p.id} post={p} signedIn={signedIn} />
            ))}
          </div>
        ) : (
          <Empty title={tab === "following" ? "Nothing here yet" : "No posts yet"}>
            {tab === "following" ? "Follow sellers and shoppers to see their posts here." : "Posts from sellers and shoppers show up here."}
          </Empty>
        )}
        {next && (
          <div className="mt-6 text-center">
            <button className="btn-ghost" onClick={() => load(next)}>
              Show more
            </button>
          </div>
        )}
      </div>
      <aside className="hidden lg:block">
        <SuggestedSellers />
      </aside>
    </div>
  );
}

function SuggestedSellers() {
  const list = useStores("popular", 6);
  if (!list.stores.length) return null;
  return (
    <div className="panel sticky top-24 p-2">
      <div className="px-3 pb-1 pt-2 font-display text-lg font-bold">Sellers to follow</div>
      {list.stores.slice(0, 5).map((s) => (
        <SellerRow key={s.sellerId} s={s} onFollow={() => list.follow(s)} />
      ))}
      <Link href="/?tab=sellers" className="block px-3 py-2 text-sm font-semibold text-brand-light hover:underline">
        Show more
      </Link>
    </div>
  );
}

function Shop() {
  const cats = useApi<{ slug: string; name: string; parentId: string | null }[]>("/categories");
  const [cat, setCat] = useState("");
  const products = useApi<{ items: any[] }>(`/products?pageSize=24${cat ? `&category=${cat}` : ""}`);
  const top = (cats.data ?? []).filter((c) => !c.parentId);
  return (
    <div>
      {!!top.length && (
        <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
          {[{ slug: "", name: "All" }, ...top].map((c) => (
            <button key={c.slug} onClick={() => setCat(c.slug)} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${cat === c.slug ? "border-brand bg-brand text-white" : "border-line bg-card text-muted hover:text-ink"}`}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {products.loading ? (
        <Loading />
      ) : products.data?.items.length ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-5 xl:grid-cols-6">
          {products.data.items.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <Empty title="No listings yet">Products show up here as sellers publish them.</Empty>
      )}
      <div className="mt-8 text-center">
        <Link href="/search" className="btn-ghost">
          Search all products
        </Link>
      </div>
    </div>
  );
}
