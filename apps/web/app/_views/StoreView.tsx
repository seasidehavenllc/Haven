"use client";
import Link from "next/link";
import { use, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { Empty, ErrorNote, Loading, ProductCard } from "@/components/ui";
import { StreamCard } from "@/components/StreamCard";
import { ReviewList } from "@/components/Reviews";

export default function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, error, loading, reload } = useApi<any>(`/stores/${slug}`);
  const { me } = useMe();
  const [following, setFollowing] = useState<boolean | null>(null);
  if (loading) return <Loading />;
  if (error || !data) return <ErrorNote error={error} />;
  const sf = data.storefront;
  return (
    <div className="space-y-8">
      <div className="-mx-4 overflow-hidden border-line sm:mx-0 sm:rounded-3xl sm:border">
        <div className="h-32 bg-gradient-to-br from-brand/60 via-card to-ai/50 sm:h-48">{sf.bannerUrl && <img src={sf.bannerUrl} alt="" className="h-full w-full object-cover" />}</div>
        <div className="bg-card px-4 pb-5 sm:px-6">
          <div className="relative -mt-10 flex items-end justify-between gap-3">
            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border-4 border-card bg-line font-display text-2xl font-bold">{sf.logoUrl ? <img src={sf.logoUrl} alt="" className="h-full w-full object-cover" /> : sf.name[0]}</div>
            <div className="flex gap-2 pb-1">
              <Link href={`/u/${data.owner.handle}`} className="btn-ghost">
                Profile
              </Link>
              {me && me.user.id !== data.owner.id && (
                <button
                  className={following ? "btn-ghost" : "btn-primary"}
                  onClick={async () => {
                    const r = await api(`/users/${data.owner.id}/follow`, { method: following ? "DELETE" : "POST", body: {} });
                    setFollowing(r.following);
                    reload();
                  }}
                >
                  {following ? "Following" : "Follow"}
                </button>
              )}
            </div>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold sm:text-3xl">{sf.name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <span>
              <b className="text-ink">{data.followers}</b> followers
            </span>
            {!!data.reviews.count && (
              <a href="#reviews">
                <b className="text-ink">★ {Number(data.reviews.average).toFixed(1)}</b> ({data.reviews.count} reviews)
              </a>
            )}
            <span>
              <b className="text-ink">{data.products.length}</b> products
            </span>
          </div>
          {sf.description && <p className="mt-3 max-w-2xl text-sm text-ink/80">{sf.description}</p>}
        </div>
      </div>
      {!!data.streams.length && (
        <section>
          <h2 className="mb-3 font-display text-xl font-semibold">Shows</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
            {data.streams.map((s: any) => (
              <StreamCard key={s.id} s={{ ...s, seller: { businessName: sf.name }, viewers: 0 }} />
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-3 font-display text-xl font-semibold">Products</h2>
        {data.products.length ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-5">
            {data.products.map((p: any) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <Empty title="No products yet" />
        )}
      </section>
      <section id="reviews">
        <h2 className="mb-3 font-display text-xl font-semibold">Reviews</h2>
        <ReviewList path={`/users/${data.owner.handle}/reviews`} sellerId={sf.sellerId} showProduct empty="No reviews yet. Buyers can rate this shop after their order ships." />
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="panel p-4 text-sm">
          <div className="label">Shipping</div>
          {sf.shippingPolicy ?? "The seller hasn't added a shipping policy yet."}
        </div>
        <div className="panel p-4 text-sm">
          <div className="label">Returns</div>
          {sf.returnPolicy ?? "The seller hasn't added a return policy yet."}
        </div>
      </section>
    </div>
  );
}
