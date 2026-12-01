"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApi } from "@/lib/hooks";
import { Empty, Loading, ProductCard } from "@/components/ui";

type Person = { id: string; handle: string; displayName: string; avatarUrl: string | null; isSeller: boolean; shopName: string | null; followerCount: number };

/** People and sellers whose name, @username or shop name matches. Each opens their profile. */
function People({ q }: { q: string }) {
  const { data } = useApi<{ users: Person[] }>(q.trim() ? `/search/people?q=${encodeURIComponent(q)}&limit=12` : null);
  if (!data?.users.length) return null;
  return (
    <div className="mb-6">
      <h2 className="mb-3 font-display text-lg font-bold">People &amp; sellers</h2>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {data.users.map((p) => (
          <Link key={p.id} href={`/u/${p.handle}`} className="panel flex w-36 shrink-0 flex-col items-center gap-1 p-3 text-center">
            <span className="grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-line text-lg font-bold">
              {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" /> : p.displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="w-full truncate text-sm font-semibold">{p.displayName}</span>
            <span className="w-full truncate text-xs text-muted">@{p.handle}</span>
            {p.isSeller && <span className="w-full truncate text-xs text-ai">{p.shopName ?? "Seller"}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Results() {
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [inStock, setInStock] = useState(false);
  const [max, setMax] = useState("");
  const cats = useApi<any[]>("/categories");
  const params = new URLSearchParams({ q, sort, pageSize: "48", ...(category ? { category } : {}), ...(inStock ? { inStock: "true" } : {}), ...(max ? { maxPrice: String(Math.round(Number(max) * 100)) } : {}) });
  const { data, loading } = useApi<{ total: number; items: any[] }>(`/products?${params}`);
  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <aside className="space-y-4">
        <div>
          <label className="label">Category</label>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            {cats.data?.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Max price ($)</label>
          <input className="input" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value.replace(/[^0-9.]/g, ""))} />
        </div>
        <div>
          <label className="label">Sort</label>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> In stock only
        </label>
      </aside>
      <section>
        {q && <People q={q} />}
        <h1 className="mb-4 font-display text-2xl font-bold">{q ? `Results for "${q}"` : "All products"} {data && <span className="text-base font-normal text-muted">({data.total})</span>}</h1>
        {loading ? <Loading /> : data?.items.length ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.items.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <Empty title="Nothing matches yet">Try fewer filters, or ask the AI shopping assistant.</Empty>
        )}
      </section>
    </div>
  );
}
export default function SearchPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Results />
    </Suspense>
  );
}
