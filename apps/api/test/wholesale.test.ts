import { describe, it, expect, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { address, buyer, getApp, seller } from "./helpers";

beforeAll(async () => {
  await getApp();
});

async function wholesaleProduct() {
  const s = await seller();
  const r = await s.call("POST", "/seller/products", {
    title: `Bulk socks ${randomUUID().slice(0, 4)}`,
    minOrderQty: 6,
    bulkTiers: [{ minQty: 24, percentOff: 20 }, { minQty: 12, percentOff: 10 }],
    variants: [
      { name: "Black", priceCents: 1000, quantity: 100 },
      { name: "White", priceCents: 1200, quantity: 100 },
    ],
  });
  expect(r.status).toBe(200);
  return { s, p: r.json };
}

describe("wholesale pricing", () => {
  it("stores tiers sorted and lets the seller edit them", async () => {
    const { s, p } = await wholesaleProduct();
    expect(p.minOrderQty).toBe(6);
    expect(p.bulkTiers).toEqual([{ minQty: 12, percentOff: 10 }, { minQty: 24, percentOff: 20 }]);
    const bad = await s.call("PATCH", `/seller/products/${p.id}`, { bulkTiers: [{ minQty: 5, percentOff: 10 }, { minQty: 5, percentOff: 20 }] });
    expect(bad.status).toBe(400);
    const ok = await s.call("PATCH", `/seller/products/${p.id}`, { minOrderQty: 1, bulkTiers: [] });
    expect(ok.json.minOrderQty).toBe(1);
    expect(ok.json.bulkTiers).toEqual([]);
  });

  it("blocks checkout below the minimum order", async () => {
    const { p } = await wholesaleProduct();
    const b = await buyer();
    await b.call("POST", "/cart/items", { variantId: p.variants[0].id, quantity: 5 });
    const t = await b.call("GET", "/cart/totals");
    expect(t.json.minimums).toEqual([expect.objectContaining({ productId: p.id, minOrderQty: 6, quantity: 5 })]);
    const co = await b.call("POST", "/checkout", { address, idempotencyKey: randomUUID() });
    expect(co.status).toBe(400);
    expect(co.json.message).toMatch(/minimum order of 6/);
  });

  it("prices tiers on the product's total across variants, in cart and checkout", async () => {
    const { p } = await wholesaleProduct();
    const b = await buyer();
    await b.call("POST", "/cart/items", { variantId: p.variants[0].id, quantity: 8 });
    await b.call("POST", "/cart/items", { variantId: p.variants[1].id, quantity: 4 });
    // 12 units in total reaches the 10% tier: 8 × $9.00 + 4 × $10.80 = $115.20
    const t = await b.call("GET", "/cart/totals");
    expect(t.json.minimums).toEqual([]);
    expect(t.json.subtotalCents).toBe(11520);
    const black = t.json.lines.find((l: any) => l.variantId === p.variants[0].id);
    expect(black).toMatchObject({ baseUnitCents: 1000, unitPriceCents: 900, percentOff: 10, nextTier: { minQty: 24, percentOff: 20 } });
    const co = await b.call("POST", "/checkout", { address, idempotencyKey: randomUUID() });
    expect(co.status).toBe(200);
    expect(co.json.orders[0].subtotalCents).toBe(11520);
    expect(co.json.orders[0].items.map((i: any) => i.unitPriceCents).sort()).toEqual([1080, 900].sort());
  });

  it("charges full price below the first tier", async () => {
    const { p } = await wholesaleProduct();
    const b = await buyer();
    await b.call("POST", "/cart/items", { variantId: p.variants[0].id, quantity: 7 });
    const t = await b.call("GET", "/cart/totals");
    expect(t.json.subtotalCents).toBe(7000);
    expect(t.json.lines[0]).toMatchObject({ percentOff: 0, nextTier: { minQty: 12, percentOff: 10 } });
  });
});
