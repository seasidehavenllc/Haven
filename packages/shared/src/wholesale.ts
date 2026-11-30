import { z } from "zod";

/**
 * Wholesale pricing. A seller can set a minimum order quantity and up to five quantity tiers
 * per product ("10+ units: 15% off"). The quantity that counts is the buyer's total for the
 * product across all its variants in one checkout. The server computes every price; the apps
 * only show what these helpers return.
 */
export type BulkTier = { minQty: number; percentOff: number };

export const BulkTiersInput = z
  .array(z.object({ minQty: z.number().int().min(2).max(10000), percentOff: z.number().int().min(1).max(90) }))
  .max(5)
  .refine((t) => new Set(t.map((x) => x.minQty)).size === t.length, "Each tier needs a different quantity")
  .transform((t) => [...t].sort((a, b) => a.minQty - b.minQty));

export const MinOrderQtyInput = z.number().int().min(1).max(10000);

/** Tiers as stored (JSON column); tolerates bad data by ignoring it. */
export function readTiers(raw: unknown): BulkTier[] {
  const r = BulkTiersInput.safeParse(raw);
  return r.success ? r.data : [];
}

/** The best tier the quantity reaches, or null. */
export function tierFor(tiers: BulkTier[], qty: number): BulkTier | null {
  let best: BulkTier | null = null;
  for (const t of tiers) if (qty >= t.minQty && (!best || t.minQty > best.minQty)) best = t;
  return best;
}

/** The next tier the buyer could reach by adding more, or null. */
export function nextTier(tiers: BulkTier[], qty: number): BulkTier | null {
  return tiers.filter((t) => t.minQty > qty).sort((a, b) => a.minQty - b.minQty)[0] ?? null;
}

export function discounted(baseCents: number, percentOff: number): number {
  return Math.round((baseCents * (100 - percentOff)) / 100);
}

/** Unit price for a variant when the buyer takes `productQty` units of the product. */
export function bulkUnitPrice(baseCents: number, tiers: BulkTier[], productQty: number): number {
  const t = tierFor(tiers, productQty);
  return t ? discounted(baseCents, t.percentOff) : baseCents;
}
