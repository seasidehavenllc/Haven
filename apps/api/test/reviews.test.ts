import { describe, it, expect, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/db";
import { address, admin, buyer, getApp, product, seller } from "./helpers";

beforeAll(async () => {
  await getApp();
});

async function boughtItem() {
  const s = await seller();
  const p = await product(s, 5, 2000);
  const b = await buyer();
  await b.call("POST", "/cart/items", { variantId: p.variants[0].id, quantity: 1 });
  const co = await b.call("POST", "/checkout", { address, idempotencyKey: randomUUID() });
  expect(co.status).toBe(200);
  const order = co.json.orders[0];
  const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
  return { s, p, b, order, itemId: item.id };
}

describe("buyer reviews", () => {
  it("lets a buyer review only after shipping, then shows it on the product, profile and store", async () => {
    const { s, p, b, order, itemId } = await boughtItem();
    const early = await b.call("POST", "/reviews", { orderItemId: itemId, rating: 5, body: "Great" });
    expect(early.status).toBe(409);

    const ship = await s.call("POST", `/seller/orders/${order.id}/ship`, { carrier: "USPS", trackingNumber: "9400 1111" });
    expect(ship.status).toBe(200);

    const stranger = await buyer();
    expect((await stranger.call("POST", "/reviews", { orderItemId: itemId, rating: 1 })).status).toBe(404);

    const r = await b.call("POST", "/reviews", { orderItemId: itemId, rating: 4, body: "Arrived fast" });
    expect(r.status).toBe(200);
    expect(r.json.rating).toBe(4);
    expect(await prisma.notification.count({ where: { userId: s.userId, type: "review.new" } })).toBe(1);

    // Editing keeps one review and doesn't notify again.
    const edit = await b.call("POST", "/reviews", { orderItemId: itemId, rating: 5, body: "Arrived fast, works great" });
    expect(edit.json.id).toBe(r.json.id);
    expect(await prisma.notification.count({ where: { userId: s.userId, type: "review.new" } })).toBe(1);

    const anon = (await getApp()).inject.bind(await getApp());
    const prod = JSON.parse((await anon({ method: "GET", url: `/products/${p.id}` })).body);
    expect(prod.rating).toMatchObject({ average: 5, count: 1 });
    expect(prod.product.reviews[0].body).toBe("Arrived fast, works great");

    const handle = `u_${s.tag}`;
    const prof = JSON.parse((await anon({ method: "GET", url: `/users/${handle}/reviews` })).body);
    expect(prof.summary.breakdown["5"]).toBe(1);
    expect(prof.reviews[0].product.id).toBe(p.id);
    const store = JSON.parse((await anon({ method: "GET", url: `/stores/shop-${s.tag}` })).body);
    expect(store.reviews).toMatchObject({ average: 5, count: 1 });

    const orders = await b.call("GET", "/orders");
    expect(orders.json[0].items[0].review.rating).toBe(5);
  });

  it("lets the seller answer, and moderators hide a reported review from every count", async () => {
    const { s, p, b, order, itemId } = await boughtItem();
    await s.call("POST", `/seller/orders/${order.id}/ship`, { carrier: "USPS", trackingNumber: "9400 2222" });
    const r = (await b.call("POST", "/reviews", { orderItemId: itemId, rating: 1, body: "Rude" })).json;

    const other = await seller();
    expect((await other.call("POST", `/seller/reviews/${r.id}/reply`, { body: "Hi" })).status).toBe(403);
    const reply = await s.call("POST", `/seller/reviews/${r.id}/reply`, { body: "Sorry, we'll make it right" });
    expect(reply.status).toBe(200);
    expect(reply.json.sellerReply).toBe("Sorry, we'll make it right");
    expect(await prisma.notification.count({ where: { userId: b.userId, type: "review.reply" } })).toBe(1);
    expect((await s.call("GET", "/seller/reviews")).json.reviews).toHaveLength(1);

    const reporter = await buyer();
    expect((await reporter.call("POST", "/reports", { targetType: "review", targetId: r.id, reason: "Abusive" })).status).toBe(200);
    const mod = await admin();
    expect((await mod.call("POST", "/admin/reports/resolve", { targetType: "review", targetId: r.id, action: "remove" })).status).toBe(200);

    const list = await s.call("GET", `/products/${p.id}/reviews`);
    expect(list.json.summary.count).toBe(0);
    expect(list.json.reviews).toHaveLength(0);
  });

  it("lets a buyer delete their own review", async () => {
    const { s, b, order, itemId } = await boughtItem();
    await s.call("POST", `/seller/orders/${order.id}/ship`, { carrier: "USPS", trackingNumber: "9400 3333" });
    const r = (await b.call("POST", "/reviews", { orderItemId: itemId, rating: 3 })).json;
    expect((await s.call("DELETE", `/reviews/${r.id}`)).status).toBe(404);
    expect((await b.call("DELETE", `/reviews/${r.id}`)).status).toBe(200);
  });
});
