"use client";
import Link from "next/link";
import { useState } from "react";
import { formatMoney } from "@haven/shared";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Empty, ErrorNote, Loading } from "@/components/ui";

const STATUS: Record<string, string> = { PAID: "Paid", FULFILLING: "Packing", SHIPPED: "Shipped", DELIVERED: "Delivered", REFUNDED: "Refunded" };
const PAYOUT: Record<string, string> = { PAID: "Sent", PROCESSING: "Sending", FAILED: "Failed" };
const date = (d: string) => new Date(d).toLocaleDateString();

export default function SellerEarnings() {
  const { data: e, loading, error, reload } = useApi<any>("/seller/earnings");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const [sent, setSent] = useState<number | null>(null);
  if (error) return <ErrorNote error={error} />;
  if (loading || !e) return <Loading />;
  const t = e.totals;

  async function cashOut() {
    setBusy(true);
    setErr(null);
    try {
      const p = await api<any>("/seller/payouts", { method: "POST" });
      setSent(p.amountCents);
      reload();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  }
  async function stripeDashboard() {
    try {
      const r = await api<any>("/seller/payouts/dashboard", { method: "POST" });
      window.open(r.url, "_blank", "noopener");
    } catch (x) {
      setErr(x);
    }
  }

  const canCashOut = e.canPayout && t.availableCents >= e.minPayoutCents;
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-bold">Earnings</h1>

      <section className="panel space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className="text-sm text-muted">Available to cash out</div>
            <div className="font-display text-3xl font-bold">{formatMoney(t.availableCents)}</div>
          </div>
          <div>
            <div className="text-sm text-muted">On hold</div>
            <div className="font-display text-2xl font-semibold">{formatMoney(t.onHoldCents)}</div>
            <div className="text-xs text-muted">Released when delivered, or {e.holdDays} days after shipping</div>
          </div>
          <div>
            <div className="text-sm text-muted">Paid out so far</div>
            <div className="font-display text-2xl font-semibold">{formatMoney(t.paidOutCents)}</div>
          </div>
        </div>
        {e.payoutsBlockedReason ? (
          <p className="rounded-xl border border-line px-3 py-2 text-sm text-muted">
            {e.payoutsBlockedReason}{" "}
            {e.payoutsMode === "stripe" && !e.canPayout && <Link href="/sell" className="underline">Payout setup</Link>}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary" disabled={!canCashOut || busy} onClick={cashOut}>
              {busy ? "Sending…" : `Cash out ${formatMoney(t.availableCents)}`}
            </button>
            {e.stripeDashboard && <button className="btn-ghost" onClick={stripeDashboard}>Bank and payout settings</button>}
            {e.payoutsMode === "test" && <span className="text-xs text-muted">Test mode: no real money moves.</span>}
          </div>
        )}
        {sent != null && <p className="text-sm text-brand-light">Payout of {formatMoney(sent)} sent.</p>}
        {err && <ErrorNote error={err} />}
      </section>

      <section className="panel space-y-2 p-5">
        <h2 className="font-display text-lg font-semibold">All-time summary</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
          <dt className="text-muted">Sales (items and shipping)</dt><dd className="text-right">{formatMoney(t.grossCents)}</dd>
          <dt className="text-muted">Refunds</dt><dd className="text-right">−{formatMoney(t.refundsCents)}</dd>
          <dt className="text-muted">Haven fee ({e.feePercent}% of items)</dt><dd className="text-right">−{formatMoney(t.feesCents)}</dd>
          <dt className="text-muted">Shipping labels and adjustments</dt><dd className="text-right">{t.adjustmentsCents < 0 ? "−" : ""}{formatMoney(Math.abs(t.adjustmentsCents))}</dd>
          <dt className="border-t border-line pt-1 font-semibold">You earned</dt><dd className="border-t border-line pt-1 text-right font-semibold">{formatMoney(t.netCents)}</dd>
        </dl>
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="font-display text-lg font-semibold">Payouts</h2>
        {!e.payouts.length ? <p className="text-sm text-muted">No payouts yet.</p> : (
          <ul className="divide-y divide-line text-sm">
            {e.payouts.map((p: any) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>{date(p.createdAt)} · <span className={p.status === "FAILED" ? "text-red-400" : "text-muted"}>{PAYOUT[p.status] ?? p.status}</span></span>
                <span className="font-semibold">{formatMoney(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="font-display text-lg font-semibold">Sales</h2>
        {!e.orders.length ? <Empty title="No sales yet">Sales show here with Haven's fee and what you keep.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {e.orders.map((o: any) => (
              <li key={o.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="truncate">{o.items.join(", ")}</div>
                  <div className="text-xs text-muted">
                    {date(o.createdAt)} · {STATUS[o.status] ?? o.status}{o.onHold ? " · on hold" : ""} · sold {formatMoney(o.grossCents)}, fee {formatMoney(o.feeCents)}{o.refundedCents ? `, refunded ${formatMoney(o.refundedCents)}` : ""}
                  </div>
                </div>
                <span className="whitespace-nowrap font-semibold">{formatMoney(o.netCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
