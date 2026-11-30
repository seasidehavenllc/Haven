import type { FastifyInstance } from "fastify";
import { prisma, type Tx } from "../db";
import { requireSeller } from "../lib/auth";
import { audit } from "../lib/audit";
import { badRequest, conflict } from "../lib/errors";
import { notify } from "../notify";
import { connectAccountStatus, connectDashboardLink, payoutsMode, transferToSeller } from "../payments";

/**
 * Seller earnings and payouts.
 *
 * Buyers pay Haven; Haven keeps its marketplace fee and pays the rest to the seller's Stripe
 * Connect account with a transfer. An order's money is on hold until the order is delivered
 * (or shipped more than HOLD_DAYS ago, for carriers that never confirm delivery), so a buyer can
 * still be refunded from it. Everything is derived from orders, refunds, the seller ledger
 * (shipping labels, adjustments) and past payouts; no running balance is stored.
 */
export const HOLD_DAYS = 14;
export const MIN_PAYOUT_CENTS = 100;

const EARNING = ["PAID", "FULFILLING", "SHIPPED", "DELIVERED", "REFUNDED"] as const;
/** Payouts that have left, or are leaving, the seller's balance. FAILED ones don't count. */
const PAYOUT_COUNTS = ["PROCESSING", "PAID"];

export async function sellerEarnings(db: Tx | typeof prisma, sellerId: string) {
  // With real Stripe, test-provider orders never count. Without it, test orders are all there is.
  const live = payoutsMode() === "stripe";
  const [orders, ledger, payouts, settings] = await Promise.all([
    db.order.findMany({
      where: { sellerId, status: { in: [...EARNING] }, ...(live ? { isTest: false } : {}) },
      select: {
        id: true, status: true, subtotalCents: true, shippingCents: true, platformFeeCents: true, createdAt: true, updatedAt: true,
        refunds: { where: { status: { not: "FAILED" } }, select: { amountCents: true } },
        items: { select: { titleSnapshot: true, quantity: true }, take: 3 },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.sellerLedgerEntry.aggregate({ where: { sellerId }, _sum: { amountCents: true } }),
    db.payout.findMany({ where: { sellerId }, orderBy: { createdAt: "desc" } }),
    db.platformSettings.findFirst({ select: { marketplaceFeeBps: true } }),
  ]);

  const releaseBefore = Date.now() - HOLD_DAYS * 86_400_000;
  let grossCents = 0, feesCents = 0, refundsCents = 0, releasedCents = 0, onHoldCents = 0;
  const rows = orders.map((o) => {
    const gross = o.subtotalCents + o.shippingCents;
    const refunded = o.status === "REFUNDED" ? gross : Math.min(gross, o.refunds.reduce((n, r) => n + r.amountCents, 0));
    // A fully refunded order earns nothing, and Haven doesn't keep its fee on it.
    const fee = o.status === "REFUNDED" ? 0 : o.platformFeeCents;
    const net = Math.max(0, gross - refunded - fee);
    const released = o.status === "DELIVERED" || o.status === "REFUNDED" || (o.status === "SHIPPED" && o.updatedAt.getTime() < releaseBefore);
    grossCents += gross;
    feesCents += fee;
    refundsCents += refunded;
    if (released) releasedCents += net;
    else onHoldCents += net;
    return {
      id: o.id, status: o.status, createdAt: o.createdAt, grossCents: gross, feeCents: fee, refundedCents: refunded, netCents: net, onHold: !released,
      items: o.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.titleSnapshot}`),
    };
  });

  const adjustmentsCents = ledger._sum.amountCents ?? 0;
  const paidOutCents = payouts.filter((p) => PAYOUT_COUNTS.includes(p.status)).reduce((n, p) => n + p.amountCents, 0);
  return {
    currency: "USD",
    feePercent: (settings?.marketplaceFeeBps ?? 800) / 100,
    holdDays: HOLD_DAYS,
    minPayoutCents: MIN_PAYOUT_CENTS,
    totals: {
      grossCents, feesCents, refundsCents, adjustmentsCents,
      netCents: grossCents - refundsCents - feesCents + adjustmentsCents,
      paidOutCents, onHoldCents,
      availableCents: releasedCents + adjustmentsCents - paidOutCents,
    },
    orders: rows.slice(0, 50),
    payouts: payouts.slice(0, 50).map((p) => ({ id: p.id, amountCents: p.amountCents, status: p.status, createdAt: p.createdAt })),
  };
}

const lockPayouts = (tx: Tx, sellerId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payouts:" + sellerId}))`;
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export async function payoutRoutes(app: FastifyInstance) {
  /** Sales, fees, refunds, money on hold, available balance and payout history. */
  app.get("/seller/earnings", async (req) => {
    const { seller } = await requireSeller(req);
    const mode = payoutsMode();
    let payoutsEnabled = seller.payoutsEnabled;
    // Stripe may have finished verifying the seller since we last looked.
    if (mode === "stripe" && seller.stripeAccountId && !payoutsEnabled) {
      const st = await connectAccountStatus(seller.stripeAccountId).catch(() => null);
      if (st?.payoutsEnabled) payoutsEnabled = (await prisma.sellerAccount.update({ where: { id: seller.id }, data: { payoutsEnabled: true } })).payoutsEnabled;
    }
    const canPayout = mode === "test" || (mode === "stripe" && !!seller.stripeAccountId && payoutsEnabled);
    const payoutsBlockedReason =
      mode === "off" ? "Payouts turn on once Haven finishes connecting Stripe. Your earnings are safe and keep adding up."
      : canPayout ? null
      : !seller.stripeAccountId ? "Set up payouts with Stripe to get paid."
      : "Stripe is still verifying your payout details.";
    return { ...(await sellerEarnings(prisma, seller.id)), payoutsMode: mode, canPayout, payoutsBlockedReason, stripeDashboard: mode === "stripe" && !!seller.stripeAccountId };
  });

  /** Cash out the whole available balance now. */
  app.post("/seller/payouts", async (req) => {
    const { user, seller } = await requireSeller(req);
    const mode = payoutsMode();
    if (mode === "off") throw conflict("Payouts aren't connected on Haven yet.");
    if (mode === "stripe" && (!seller.stripeAccountId || !seller.payoutsEnabled)) throw conflict("Finish setting up payouts with Stripe first.");

    // The lock makes two taps at once pay out once: the second sees the first PROCESSING payout.
    const payout = await prisma.$transaction(async (tx) => {
      await lockPayouts(tx, seller.id);
      const { totals } = await sellerEarnings(tx, seller.id);
      if (totals.availableCents < MIN_PAYOUT_CENTS) throw badRequest(`You need at least ${usd(MIN_PAYOUT_CENTS)} available to cash out.`);
      const p = await tx.payout.create({ data: { sellerId: seller.id, amountCents: totals.availableCents, status: "PROCESSING" } });
      await audit(tx, { actorId: user.id, action: "seller.payout.request", targetType: "seller", targetId: seller.id, data: { payoutId: p.id, amountCents: p.amountCents } });
      return p;
    });

    let providerRef = `test_payout_${payout.id}`;
    if (mode === "stripe") {
      try {
        providerRef = await transferToSeller({ accountId: seller.stripeAccountId!, amountCents: payout.amountCents, currency: "USD", payoutId: payout.id });
      } catch (e: any) {
        await prisma.payout.update({ where: { id: payout.id }, data: { status: "FAILED" } });
        throw conflict(`Payout didn't go through: ${e?.message ?? "Stripe couldn't send it."} Your balance is unchanged.`);
      }
    }
    const done = await prisma.payout.update({ where: { id: payout.id }, data: { status: "PAID", providerRef } });
    await notify({
      userId: user.id, type: "payout.sent", title: `Payout of ${usd(done.amountCents)} sent`,
      body: mode === "stripe" ? "It's on its way to your bank through Stripe." : "Test payout: no real money moved.",
      link: "/seller/earnings", data: { payoutId: done.id },
    });
    return { id: done.id, amountCents: done.amountCents, status: done.status, createdAt: done.createdAt };
  });

  /** Sign-in link to the seller's Stripe Express dashboard: bank account, payout schedule, tax forms. */
  app.post("/seller/payouts/dashboard", async (req) => {
    const { seller } = await requireSeller(req);
    if (payoutsMode() !== "stripe" || !seller.stripeAccountId) throw conflict("Stripe payouts aren't set up for this shop.");
    return { url: await connectDashboardLink(seller.stripeAccountId) };
  });
}
