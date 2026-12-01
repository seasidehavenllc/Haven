import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { formatMoney } from "@haven/shared";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Btn, Empty, ErrorNote, Loading, Notice, T, s, useColors } from "@/components/ui";

const STATUS: Record<string, string> = { PAID: "Paid", FULFILLING: "Packing", SHIPPED: "Shipped", DELIVERED: "Delivered", REFUNDED: "Refunded" };
const PAYOUT: Record<string, string> = { PAID: "Sent", PROCESSING: "Sending", FAILED: "Failed" };
const date = (d: string) => new Date(d).toLocaleDateString();

/** A seller's sales, Haven's fees, money on hold, payouts, and the cash-out button. */
export default function Earnings() {
  const c = useColors();
  const { data: e, loading, error, reload } = useApi<any>("/seller/earnings");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const [sent, setSent] = useState<number | null>(null);
  // Coming back from payout setup: show the new status.
  useFocusEffect(useCallback(() => { reload(); }, []));
  if (error) return <View style={s.screen}><ErrorNote error={error} /></View>;
  if (!e) return <Loading />;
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

  const card = [s.card, { borderColor: c.line, backgroundColor: c.card }];
  const line = (label: string, cents: number, opts: { minus?: boolean; bold?: boolean } = {}) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <T size={14} color={opts.bold ? undefined : c.muted} weight={opts.bold ? "700" : undefined}>{label}</T>
      <T size={14} weight={opts.bold ? "700" : undefined}>{opts.minus && cents > 0 ? "−" : cents < 0 ? "−" : ""}{formatMoney(Math.abs(cents))}</T>
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: c.paper }} contentContainerStyle={s.screen} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      <View style={card}>
        <T size={13} color={c.muted}>Available to cash out</T>
        <T size={34} weight="800">{formatMoney(t.availableCents)}</T>
        <View style={{ flexDirection: "row", gap: 24 }}>
          <View>
            <T size={12} color={c.muted}>On hold</T>
            <T size={16} weight="700">{formatMoney(t.onHoldCents)}</T>
          </View>
          <View>
            <T size={12} color={c.muted}>Paid out</T>
            <T size={16} weight="700">{formatMoney(t.paidOutCents)}</T>
          </View>
        </View>
        <T size={12} color={c.muted}>Money from an order is on hold until it's delivered, or {e.holdDays} days after it ships.</T>
        {e.payoutsBlockedReason ? (
          <>
            <Notice>{e.payoutsBlockedReason}</Notice>
            {e.payoutsMode === "stripe" && <Btn title="Set up payouts" icon="shield-checkmark-outline" onPress={() => router.push("/payouts")} />}
          </>
        ) : (
          <>
            <Btn title={`Cash out ${formatMoney(t.availableCents)}`} icon="cash-outline" busy={busy} disabled={t.availableCents < e.minPayoutCents} onPress={cashOut} />
            <Btn title="Payout settings" kind="ghost" icon="card-outline" onPress={() => router.push("/payouts")} />
            {e.payoutsMode === "test" && <T size={12} color={c.muted}>Test mode: no real money moves.</T>}
          </>
        )}
        {sent != null && <Notice tone="ok">Payout of {formatMoney(sent)} sent.</Notice>}
        <ErrorNote error={err} />
      </View>

      <View style={card}>
        <T size={17} weight="700">All-time summary</T>
        {line("Sales (items and shipping)", t.grossCents)}
        {line("Refunds", t.refundsCents, { minus: true })}
        {line(`Haven fee (${e.feePercent}% of items)`, t.feesCents, { minus: true })}
        {line("Shipping labels and adjustments", t.adjustmentsCents)}
        <View style={{ height: 1, backgroundColor: c.line }} />
        {line("You earned", t.netCents, { bold: true })}
      </View>

      <T size={18} weight="700">Payouts</T>
      {!e.payouts.length ? <T size={13} color={c.muted}>No payouts yet.</T> : e.payouts.map((p: any) => (
        <View key={p.id} style={[...card, { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10 }]}>
          <T size={14} color={p.status === "FAILED" ? c.live : c.muted}>{date(p.createdAt)} · {PAYOUT[p.status] ?? p.status}</T>
          <T size={14} weight="700">{formatMoney(p.amountCents)}</T>
        </View>
      ))}

      <T size={18} weight="700">Sales</T>
      {!e.orders.length ? <Empty title="No sales yet">Sales show here with Haven's fee and what you keep.</Empty> : e.orders.map((o: any) => (
        <View key={o.id} style={[...card, { flexDirection: "row", gap: 12, paddingVertical: 10 }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <T size={14} lines={1}>{o.items.join(", ")}</T>
            <T size={12} color={c.muted}>{date(o.createdAt)} · {STATUS[o.status] ?? o.status}{o.onHold ? " · on hold" : ""}</T>
            <T size={12} color={c.muted}>Sold {formatMoney(o.grossCents)} · fee {formatMoney(o.feeCents)}{o.refundedCents ? ` · refunded ${formatMoney(o.refundedCents)}` : ""}</T>
          </View>
          <T size={15} weight="700">{formatMoney(o.netCents)}</T>
        </View>
      ))}
    </ScrollView>
  );
}
