import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/db";
import { env } from "../src/env";
import { address, buyer, getApp, product, seller } from "./helpers";

beforeAll(async () => {
  await getApp();
});
afterEach(() => {
  vi.unstubAllGlobals();
  env.STRIPE_SECRET_KEY = undefined;
});

/** A seller with one paid $20 order (8% fee → $18.40 to the seller). */
async function sellerWithSale() {
  const s = await seller();
  const p = await product(s, 5, 2000);
  const b = await buyer();
  await b.call("POST", "/cart/items", { variantId: p.variants[0].id, quantity: 1 });
  const co = await b.call("POST", "/checkout", { address, idempotencyKey: randomUUID() });
  expect(co.status).toBe(200);
  return { s, order: co.json.orders[0] };
}

describe("seller earnings and payouts", () => {
  it("holds money until delivery, then lets the seller cash out once", async () => {
    const { s, order } = await sellerWithSale();
    let e = (await s.call("GET", "/seller/earnings")).json;
    expect(e.payoutsMode).toBe("test");
    expect(e.canPayout).toBe(true);
    expect(e.totals).toMatchObject({ grossCents: 2000, feesCents: 160, onHoldCents: 1840, availableCents: 0 });
    expect(e.orders[0]).toMatchObject({ id: order.id, netCents: 1840, onHold: true });
    expect((await s.call("POST", "/seller/payouts")).status).toBe(400);

    // Delivered, a $5 partial refund and a $6.85 shipping label.
    await prisma.order.update({ where: { id: order.id }, data: { status: "DELIVERED" } });
    await prisma.refund.create({ data: { orderId: order.id, amountCents: 500, status: "SUCCEEDED" } });
    await prisma.sellerLedgerEntry.create({ data: { sellerId: s.sellerId, amountCents: -685, kind: "LABEL_PURCHASE", idempotencyKey: `label:${randomUUID()}` } });
    e = (await s.call("GET", "/seller/earnings")).json;
    expect(e.totals).toMatchObject({ refundsCents: 500, adjustmentsCents: -685, onHoldCents: 0, availableCents: 2000 - 500 - 160 - 685 });

    // Two taps at once pay out once.
    const [a, b] = await Promise.all([s.call("POST", "/seller/payouts"), s.call("POST", "/seller/payouts")]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
    const paid = a.status === 200 ? a.json : b.json;
    expect(paid).toMatchObject({ amountCents: 655, status: "PAID" });
    e = (await s.call("GET", "/seller/earnings")).json;
    expect(e.totals).toMatchObject({ paidOutCents: 655, availableCents: 0 });
    expect(e.payouts).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: s.userId, type: "payout.sent" } })).toBe(1);
  });

  it("a fully refunded order earns nothing and charges no fee", async () => {
    const { s, order } = await sellerWithSale();
    await prisma.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
    const e = (await s.call("GET", "/seller/earnings")).json;
    expect(e.totals).toMatchObject({ grossCents: 2000, refundsCents: 2000, feesCents: 0, availableCents: 0, onHoldCents: 0 });
  });

  it("sends a Stripe transfer to the seller's connected account, and a failed one leaves the balance", async () => {
    const { s, order } = await sellerWithSale();
    await prisma.order.update({ where: { id: order.id }, data: { status: "DELIVERED", isTest: false } });
    await prisma.sellerAccount.update({ where: { id: s.sellerId }, data: { stripeAccountId: `acct_${randomUUID().slice(0, 8)}`, payoutsEnabled: true } });
    env.STRIPE_SECRET_KEY = "sk_test_abc";
    const calls: { url: string; body: string; key: string }[] = [];
    let fail = true;
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      calls.push({ url, body: String(init?.body ?? ""), key: init?.headers?.["idempotency-key"] });
      if (fail) return Response.json({ error: { message: "Insufficient funds in Stripe account." } }, { status: 400 });
      return Response.json({ id: "tr_123" });
    });

    const bad = await s.call("POST", "/seller/payouts");
    expect(bad.status).toBe(409);
    expect(bad.json.message).toContain("Insufficient funds");
    expect((await s.call("GET", "/seller/earnings")).json.totals.availableCents).toBe(1840);

    fail = false;
    const ok = await s.call("POST", "/seller/payouts");
    expect(ok.status).toBe(200);
    const t = calls.at(-1)!;
    expect(t.url).toContain("/v1/transfers");
    expect(new URLSearchParams(t.body).get("amount")).toBe("1840");
    expect(t.key).toBe(`payout-${ok.json.id}`);
    expect((await prisma.payout.findUnique({ where: { id: ok.json.id } }))!.providerRef).toBe("tr_123");
  });

  it("explains why payouts are off before Stripe is connected", async () => {
    const { s } = await sellerWithSale();
    env.STRIPE_SECRET_KEY = "sk_test_abc";
    vi.stubGlobal("fetch", async () => Response.json({ payouts_enabled: false, details_submitted: false }));
    const e = (await s.call("GET", "/seller/earnings")).json;
    expect(e.canPayout).toBe(false);
    expect(e.payoutsBlockedReason).toMatch(/Set up payouts/);
    // Test-provider orders don't count once real Stripe is on.
    expect(e.totals.grossCents).toBe(0);
  });

  it("sets up payouts: test mode turns on at once; Stripe creates one account per seller and links to its form", async () => {
    const t = await seller();
    expect((await t.call("GET", "/seller/payouts/account")).json.status).toBe("not_started");
    expect((await t.call("POST", "/seller/payouts/setup")).json).toMatchObject({ mode: "test", done: true });
    expect((await t.call("GET", "/seller/payouts/account")).json.status).toBe("active");

    const s = await seller();
    env.STRIPE_SECRET_KEY = "sk_test_abc";
    const calls: { url: string; body: string; key: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      calls.push({ url, body: String(init?.body ?? ""), key: init?.headers?.["idempotency-key"] });
      if (url.endsWith("/v1/accounts")) return Response.json({ id: "acct_new1" });
      if (url.includes("/v1/accounts/acct_new1") && !init?.method) return Response.json({ details_submitted: false, payouts_enabled: false, requirements: { currently_due: ["individual.verification.document", "external_account"], past_due: [] } });
      if (url.endsWith("/v1/account_links")) return Response.json({ url: "https://connect.stripe.com/setup/x" });
      return new Response("nope", { status: 404 });
    });
    const r = await s.call("POST", "/seller/payouts/setup");
    expect(r.json).toMatchObject({ mode: "stripe", done: false, url: "https://connect.stripe.com/setup/x" });
    const created = calls.find((c) => c.url.endsWith("/v1/accounts"))!;
    expect(created.key).toMatch(new RegExp(`^connect-seller-${s.sellerId}-\\d+$`));
    expect(new URLSearchParams(created.body).get("email")).toBe(`${s.tag}@test.dev`);
    // A second tap reuses the same account.
    await s.call("POST", "/seller/payouts/setup");
    expect(calls.filter((c) => c.url.endsWith("/v1/accounts"))).toHaveLength(1);
    const st = (await s.call("GET", "/seller/payouts/account")).json;
    expect(st).toMatchObject({ status: "incomplete", connected: true, payoutsEnabled: false });
    expect(st.needs).toEqual(["Photo ID", "Bank account"]);
    expect((await s.call("POST", "/seller/payouts")).status).toBe(409);
  });

  it("limits setup links per hour and cash-outs per day", async () => {
    const s = await seller();
    await prisma.auditLog.createMany({ data: Array.from({ length: 10 }, () => ({ actorId: s.userId, action: "seller.payouts.setup" })) });
    expect((await s.call("POST", "/seller/payouts/setup")).status).toBe(429);

    const { s: t } = await sellerWithSale();
    await prisma.payout.createMany({ data: Array.from({ length: 3 }, () => ({ sellerId: t.sellerId, amountCents: 0, status: "FAILED" })) });
    const r = await t.call("POST", "/seller/payouts");
    expect(r.status).toBe(429);
    expect(r.json.message).toMatch(/3 times a day/);
  });
});
