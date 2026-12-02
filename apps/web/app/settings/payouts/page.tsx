"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { ErrorNote, Loading } from "@/components/ui";

const STATUS: Record<string, [string, string]> = {
  active: ["Payouts are on", "Stripe verified you and your bank. You can cash out from Earnings."],
  incomplete: ["Finish setting up payouts", "Stripe needs a few details before it can pay you."],
  action_needed: ["Stripe needs more information", "Payouts are paused until you add what's below."],
  pending: ["Stripe is checking your details", "This usually takes a few minutes, sometimes a day or two."],
  not_started: ["Set up payouts", "Haven pays you through Stripe. Stripe checks your ID and bank account in your name."],
};

/** Sellers set up and manage how they get paid. Stripe holds the ID, tax and bank details; Haven never sees them. */
export default function PayoutSettings() {
  const { me, ready } = useMe();
  const { data: a, error, reload } = useApi<any>(me?.canSell ? "/seller/payouts/account" : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  if (!ready) return <Loading />;
  if (!me?.canSell)
    return (
      <p className="text-center">
        Payouts are for sellers. <Link href="/sell" className="underline">Apply to sell</Link>
      </p>
    );
  if (error) return <ErrorNote error={error} />;
  if (!a) return <Loading />;

  async function open() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/seller/payouts/setup", { method: "POST" });
      if (r.url) window.location.href = r.url;
      else reload();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  }

  const [title, body] = STATUS[a.status] ?? STATUS.not_started!;
  const label = a.status === "active" ? (a.mode === "stripe" ? "Change bank or tax details" : null) : a.connected ? "Continue with Stripe" : "Set up payouts with Stripe";
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Payouts</h1>
      {a.mode === "off" ? (
        <p className="panel p-5 text-sm text-muted">Payouts turn on once Haven finishes connecting Stripe. Your earnings are safe and keep adding up.</p>
      ) : (
        <section className="panel space-y-4 p-5">
          <div>
            <div className="font-display text-lg font-semibold">{title}</div>
            <p className="text-sm text-muted">{body}</p>
          </div>
          {!!a.needs?.length && (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {a.needs.map((n: string) => <li key={n}>{n}</li>)}
            </ul>
          )}
          {a.bank && <p className="text-sm">Paid to {a.bank.name} •••• {a.bank.last4}</p>}
          {a.mode === "test" && <p className="text-xs text-muted">Test mode: setup finishes instantly and no real money moves.</p>}
          {label && <button className="btn-primary" disabled={busy} onClick={open}>{busy ? "Opening Stripe…" : label}</button>}
          {a.error && <p className="text-sm text-muted">{a.error}</p>}
          <ErrorNote error={err} />
          <p className="text-xs text-muted">
            Stripe verifies your identity and only pays to a bank account in your own name. Haven never sees your ID, SSN or bank number.
          </p>
        </section>
      )}
      <Link href="/seller/earnings" className="text-sm underline">See earnings</Link>
    </div>
  );
}
