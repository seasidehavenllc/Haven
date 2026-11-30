import { discounted, readTiers, tierFor } from "@haven/shared";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { Btn, ErrorNote, Field, Money, Notice, T, s, useColors } from "@/components/ui";

/** − [qty] + control. Typing is allowed for wholesale-size orders. */
export function QtyStepper({ value, min = 1, max = 10000, onChange }: { value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  const c = useColors();
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n || min)));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Btn kind="ghost" title="−" disabled={value <= min} onPress={() => set(value - 1)} style={{ minHeight: 32, paddingHorizontal: 10 }} />
      <TextInput
        accessibilityLabel="Quantity"
        keyboardType="number-pad"
        value={String(value)}
        onChangeText={(t) => set(Number(t.replace(/\D/g, "")))}
        style={{ minWidth: 44, textAlign: "center", color: c.ink, borderWidth: 1, borderColor: c.line, borderRadius: 8, paddingVertical: 4 }}
      />
      <Btn kind="ghost" title="+" disabled={value >= max} onPress={() => set(value + 1)} style={{ minHeight: 32, paddingHorizontal: 10 }} />
    </View>
  );
}

/** Minimum order and quantity discounts for a product, highlighting the tier `qty` reaches. */
export function BulkPricing({ product, baseCents, qty }: { product: any; baseCents: number; qty: number }) {
  const c = useColors();
  const tiers = readTiers(product.bulkTiers);
  const moq = product.minOrderQty ?? 1;
  if (moq <= 1 && !tiers.length) return null;
  const active = tierFor(tiers, qty);
  return (
    <View style={[s.card, { borderColor: c.line, backgroundColor: c.card, gap: 4 }]}>
      <T size={13} weight="700">Wholesale pricing</T>
      {moq > 1 && <T size={13} color={c.muted}>Minimum order: {moq} units</T>}
      {tiers.map((t) => (
        <View key={t.minQty} style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <T size={13} weight={active?.minQty === t.minQty ? "700" : "400"} color={active?.minQty === t.minQty ? c.ok : undefined}>{t.minQty}+ units · {t.percentOff}% off</T>
          <Money cents={discounted(baseCents, t.percentOff)} weight="500" />
        </View>
      ))}
    </View>
  );
}

/** Seller sets the minimum order and up to five quantity discounts for one of their listings. */
export function WholesaleEditor({ product, onSaved }: { product: any; onSaved: (p: any) => void }) {
  const c = useColors();
  const [moq, setMoq] = useState(String(product.minOrderQty ?? 1));
  const [rows, setRows] = useState(readTiers(product.bulkTiers).map((t) => ({ minQty: String(t.minQty), percentOff: String(t.percentOff) })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const [saved, setSaved] = useState(false);
  const digits = (t: string) => t.replace(/\D/g, "");
  const save = async () => {
    setBusy(true);
    setErr(null);
    setSaved(false);
    try {
      const bulkTiers = rows.filter((r) => r.minQty && r.percentOff).map((r) => ({ minQty: Number(r.minQty), percentOff: Number(r.percentOff) }));
      onSaved(await api(`/seller/products/${product.id}`, { method: "PATCH", body: { minOrderQty: Number(moq) || 1, bulkTiers } }));
      setSaved(true);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <T size={13} weight="700">Wholesale pricing</T>
      <Field label="Minimum order (units)" keyboardType="number-pad" value={moq} onChangeText={(t) => setMoq(digits(t))} />
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="Buy at least" keyboardType="number-pad" value={r.minQty} onChangeText={(t) => setRows(rows.map((x, j) => (j === i ? { ...x, minQty: digits(t) } : x)))} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="% off" keyboardType="number-pad" value={r.percentOff} onChangeText={(t) => setRows(rows.map((x, j) => (j === i ? { ...x, percentOff: digits(t) } : x)))} />
          </View>
          <Btn kind="ghost" title="Remove" onPress={() => setRows(rows.filter((_, j) => j !== i))} style={{ minHeight: 44, paddingHorizontal: 10 }} />
        </View>
      ))}
      {rows.length < 5 && <Btn kind="ghost" title="Add a quantity discount" onPress={() => setRows([...rows, { minQty: "", percentOff: "" }])} />}
      <T size={12} color={c.muted}>Discounts count all of a buyer's units of this product, across options, in one order.</T>
      <ErrorNote error={err} />
      {saved && <Notice tone="ok">Wholesale pricing saved.</Notice>}
      <Btn title="Save wholesale pricing" busy={busy} onPress={save} />
    </View>
  );
}
