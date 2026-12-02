"use client";
import Link from "next/link";
import { useApi, useMe, useRealtime } from "@/lib/hooks";
import { Loading, Money } from "@/components/ui";
import { PageHeader } from "@/components/layout";
import { Icon, type IconName } from "@/components/icons";

export default function SellerOverview() {
  const { me } = useMe();
  const orders = useApi<any[]>("/seller/orders");
  const products = useApi<any[]>("/seller/products");
  const billing = useApi<any>("/seller/ai/billing");
  const scans = useApi<any[]>("/seller/scans?status=READY");
  useRealtime(null, { "order:created": () => orders.reload(), "credits:changed": () => billing.reload() });
  if (orders.loading || products.loading) return <Loading />;
  const paid = (orders.data ?? []).filter((o) => !["PENDING_PAYMENT", "CANCELLED"].includes(o.status));
  const real = paid.filter((o) => !o.isTest);
  const revenue = real.reduce((s, o) => s + o.totalCents - o.platformFeeCents, 0);
  const lowStock = (products.data ?? []).flatMap((p) => p.variants.filter((v: any) => v.quantity > 0 && v.quantity <= 2).map((v: any) => ({ p, v })));
  const toShip = paid.filter((o) => o.status === "PAID").length;
  const stat = (icon: IconName, label: string, value: React.ReactNode, sub?: string, href?: string) => {
    const body = (
      <>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
          <Icon name={icon} size={15} className="text-brand-light" />
          {label}
        </div>
        <div className="mt-2 font-display text-2xl font-bold">{value}</div>
        {sub && <div className="mt-0.5 truncate text-xs text-muted">{sub}</div>}
      </>
    );
    return href ? (
      <Link href={href} className="panel block min-w-0 p-4 transition hover:border-brand/50">
        {body}
      </Link>
    ) : (
      <div className="panel min-w-0 p-4">{body}</div>
    );
  };
  const tiles: [string, IconName, string, string][] = [
    ["/seller/products", "tag", "Products", "Add, edit and restock"],
    ["/seller/orders", "receipt", "Orders", toShip ? `${toShip} waiting to ship` : "Track and fulfil"],
    ["/seller/shipping", "truck", "Shipping", "Rates and ship-from"],
    ["/seller/earnings", "wallet", "Earnings", "Balance and cash outs"],
    ["/seller/ai-agents", "bot", "AI salespeople", "Hosts that sell for you"],
    ["/seller/reviews", "star", "Reviews", "What buyers say"],
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Seller mode"
        title={`Hi, ${me?.user.displayName.split(" ")[0] ?? "there"}`}
        subtitle="Here's how your shop is doing."
        actions={
          <>
            <Link href="/seller/streams" className="btn-primary">
              <Icon name="live" size={17} /> Go live
            </Link>
            <Link href="/seller/scan" className="btn-ghost">
              <Icon name="camera" size={17} /> Scan an item
            </Link>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stat("chart", "Net sales", <Money cents={revenue} />, `${real.length} paid orders${paid.length > real.length ? ` · ${paid.length - real.length} test` : ""}`, "/seller/earnings")}
        {stat("truck", "To ship", toShip, toShip ? "Ship these first" : "All caught up", "/seller/orders")}
        {stat("tag", "Active products", (products.data ?? []).filter((p) => p.status === "ACTIVE").length, undefined, "/seller/products")}
        {stat("sparkle", "AI credits", billing.data?.balance?.total ?? "—", billing.data?.subscription?.plan.name, "/seller/ai")}
      </div>
      {!!scans.data?.length && (
        <Link href="/seller/scan" className="panel flex items-center justify-between gap-3 border-ai/40 bg-ai/10 p-4 text-sm">
          <span className="flex items-center gap-2">
            <Icon name="sparkle" size={18} className="text-ai" />
            <span>
              <b>{scans.data.length}</b> AI drafts waiting for your review
            </span>
          </span>
          <span className="shrink-0 font-semibold text-brand-light">Review</span>
        </Link>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map(([href, icon, label, sub]) => (
          <Link key={href} href={href} className="panel flex items-center gap-3 p-4 transition hover:border-brand/50">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand-light">
              <Icon name={icon} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{label}</span>
              <span className="block truncate text-xs text-muted">{sub}</span>
            </span>
            <Icon name="chevron" size={18} className="shrink-0 text-muted" />
          </Link>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Recent orders</h2>
            <Link href="/seller/orders" className="text-sm font-semibold text-brand-light hover:underline">
              See all
            </Link>
          </div>
          {orders.data?.length ? (
            <ul className="divide-y divide-line text-sm">
              {orders.data.slice(0, 8).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {o.items[0]?.titleSnapshot}
                      {o.items.length > 1 && ` +${o.items.length - 1}`}
                    </span>
                    <span className="block truncate text-xs text-muted">@{o.buyer.handle}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {o.isTest && <span className="chip bg-warn/15 text-warn">Test</span>}
                    <b>
                      <Money cents={o.totalCents} />
                    </b>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted">No orders yet. Go live or share your store to get your first sale.</p>
          )}
        </div>
        <div className="panel p-4">
          <h2 className="mb-2 font-display text-lg font-bold">Low stock</h2>
          {lowStock.length ? (
            <ul className="divide-y divide-line text-sm">
              {lowStock.map(({ p, v }) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate">
                    {p.title}
                    <span className="text-muted"> · {v.name}</span>
                  </span>
                  <span className="chip shrink-0 bg-warn/15 text-warn">{v.quantity} left</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted">Everything is well stocked.</p>
          )}
        </div>
      </div>
    </div>
  );
}
