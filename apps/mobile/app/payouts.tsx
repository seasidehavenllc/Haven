import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Btn, ErrorNote, Loading, Notice, T, s, useColors } from "@/components/ui";

const STATUS: Record<string, [string, string]> = {
  active: ["Payouts are on", "Stripe verified you and your bank. You can cash out from Earnings."],
  incomplete: ["Finish setting up payouts", "Stripe needs a few details before it can pay you."],
  action_needed: ["Stripe needs more information", "Payouts are paused until you add what's below."],
  pending: ["Stripe is checking your details", "This usually takes a few minutes, sometimes a day or two."],
  not_started: ["Set up payouts", "Haven pays you through Stripe. Stripe checks your ID and bank account in your name."],
};

/** Sellers set up and manage how they get paid. Stripe holds the ID, tax and bank details; Haven never sees them. */
export default function Payouts() {
  const c = useColors();
  const { data: a, loading, error, reload } = useApi<any>("/seller/payouts/account");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  if (error) return <View style={s.screen}><ErrorNote error={error} /></View>;
  if (!a) return <Loading />;

  async function open() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/seller/payouts/setup", { method: "POST" });
      // Stripe's form opens in an in-app browser; when the seller closes it, show the new status.
      if (r.url) await WebBrowser.openBrowserAsync(r.url);
      reload();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  }

  const [title, body] = STATUS[a.status] ?? STATUS.not_started!;
  const label = a.status === "active" ? (a.mode === "stripe" ? "Change bank or tax details" : null) : a.connected ? "Continue with Stripe" : "Set up payouts with Stripe";
  return (
    <ScrollView style={{ backgroundColor: c.paper }} contentContainerStyle={s.screen} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      {a.mode === "off" ? (
        <Notice>Payouts turn on once Haven finishes connecting Stripe. Your earnings are safe and keep adding up.</Notice>
      ) : (
        <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
          <T size={18} weight="800">{title}</T>
          <T size={14} color={c.muted}>{body}</T>
          {!!a.needs?.length && a.needs.map((n: string) => <T key={n} size={14}>• {n}</T>)}
          {a.bank && <T size={14}>Paid to {a.bank.name} •••• {a.bank.last4}</T>}
          {a.mode === "test" && <T size={12} color={c.muted}>Test mode: setup finishes instantly and no real money moves.</T>}
          {label && <Btn title={label} icon={a.status === "active" ? "card-outline" : "shield-checkmark-outline"} busy={busy} onPress={open} />}
          {a.error && <T size={13} color={c.muted}>{a.error}</T>}
          <ErrorNote error={err} />
          <T size={12} color={c.muted}>Stripe verifies your identity and only pays to a bank account in your own name. Haven never sees your ID, SSN or bank number.</T>
        </View>
      )}
    </ScrollView>
  );
}
