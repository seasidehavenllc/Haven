import type { FastifyInstance } from "fastify";
import { prisma, type Tx } from "../db";
import { requireSeller } from "../lib/auth";
import { audit } from "../lib/audit";
import { env } from "../env";
import { badRequest, conflict, HttpError } from "../lib/errors";
import { notify } from "../notify";
import { StripeError, connectAccountDetails, connectAccountStatus, connectDashboardLink, connectOnboardingLink, createSellerConnectAccount, payoutsMode, transferToSeller } from "../payments";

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
/** Abuse limits: cash-outs per seller per day, and Stripe setup links per seller per hour. */
export const MAX_PAYOUTS_PER_DAY = 3;
export const MAX_SETUP_LINKS_PER_HOUR = 10;

const tooMany = (msg: string) => new HttpError(429, "rate_limited", msg);
const webOrigin = () => env.WEB_ORIGIN.split(",")[0]!.trim().replace(/\/+$/, "");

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
  app.post("/seller/payouts", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req) => {
    const { user, seller } = await requireSeller(req);
    const mode = payoutsMode();
    if (mode === "off") throw conflict("Payouts aren't connected on Haven yet.");
    if (mode === "stripe" && (!seller.stripeAccountId || !seller.payoutsEnabled)) throw conflict("Finish setting up payouts with Stripe first.");

    // The lock makes two taps at once pay out once: the second sees the first PROCESSING payout.
    const payout = await prisma.$transaction(async (tx) => {
      await lockPayouts(tx, seller.id);
      const today = await tx.payout.count({ where: { sellerId: seller.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
      if (today >= MAX_PAYOUTS_PER_DAY) throw tooMany(`You can cash out up to ${MAX_PAYOUTS_PER_DAY} times a day. Try again tomorrow.`);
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

  /**
   * Payout settings: whether the seller's Stripe account exists, is verified and can be paid,
   * what Stripe still needs, and the last 4 of the bank. Stripe holds the identity, tax and bank details.
   */
  app.get("/seller/payouts/account", async (req) => {
    const { seller } = await requireSeller(req);
    const mode = payoutsMode();
    const base = { mode, connected: !!seller.stripeAccountId, detailsSubmitted: false, payoutsEnabled: seller.payoutsEnabled, needs: [] as string[], disabledReason: null as string | null, bank: null as null | { name: string; last4: string } };
    if (mode !== "stripe" || !seller.stripeAccountId) return { ...base, status: mode === "test" && seller.payoutsEnabled ? "active" : "not_started" };
    const d = await connectAccountDetails(seller.stripeAccountId).catch(() => null);
    if (!d) return { ...base, status: seller.payoutsEnabled ? "active" : "pending", error: "Couldn't reach Stripe. Try again in a minute." };
    // Keep our copy in step with Stripe both ways: Stripe can switch payouts off if something needs checking.
    if (d.payoutsEnabled !== seller.payoutsEnabled) await prisma.sellerAccount.update({ where: { id: seller.id }, data: { payoutsEnabled: d.payoutsEnabled } });
    const needs = [...new Set([...d.pastDue, ...d.currentlyDue])].map(requirementLabel);
    const status = d.payoutsEnabled && !needs.length ? "active" : !d.detailsSubmitted ? "incomplete" : needs.length ? "action_needed" : "pending";
    return { ...base, ...d, needs: [...new Set(needs)], status };
  });

  /**
   * Start, finish or update payout setup. Returns a one-time link to Stripe's hosted form, where the
   * seller verifies their identity and adds a bank account in their own name. Haven creates the
   * Stripe account itself, with the seller's own login email, and never accepts an account id from
   * the app, so a seller can't attach someone else's Stripe account. One Stripe account per seller.
   */
  app.post("/seller/payouts/setup", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req) => {
    const { user, seller } = await requireSeller(req);
    const mode = payoutsMode();
    if (mode === "off") throw conflict("Payouts aren't connected on Haven yet.");
    const recent = await prisma.auditLog.count({ where: { actorId: user.id, action: "seller.payouts.setup", createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
    if (recent >= MAX_SETUP_LINKS_PER_HOUR) throw tooMany("Too many tries. Wait an hour and try again.");
    await audit(prisma, { actorId: user.id, action: "seller.payouts.setup", targetType: "seller", targetId: seller.id, ip: req.ip });

    if (mode === "test") {
      await prisma.sellerAccount.update({ where: { id: seller.id }, data: { stripeAccountId: seller.stripeAccountId ?? `acct_test_${seller.id}`, payoutsEnabled: true } });
      return { mode, done: true };
    }
    let accountId = seller.stripeAccountId;
    const d = accountId ? await connectAccountDetails(accountId).catch((e) => e) : null;
    // An account saved under a different Stripe platform (Haven switched Stripe accounts) can't be used: start a new one.
    const stale = d instanceof StripeError && (d.code === "resource_missing" || d.code === "account_invalid" || d.status === 403);
    if (stale) accountId = null;
    if (!accountId) {
      // Reuse the account the seller started while applying, if it isn't attached to another shop.
      const app = await prisma.sellerApplication.findUnique({ where: { userId: user.id }, select: { stripeAccountId: true } });
      let fromApp = !stale && app?.stripeAccountId && !app.stripeAccountId.startsWith("acct_test_") ? app.stripeAccountId : null;
      // A sandbox account saved before Haven switched Stripe to live mode doesn't exist in live mode.
      if (fromApp) {
        const appAcct = await connectAccountDetails(fromApp).catch((e) => e);
        if (appAcct instanceof StripeError && (appAcct.code === "resource_missing" || appAcct.code === "account_invalid" || appAcct.status === 403)) fromApp = null;
      }
      const taken = fromApp ? await prisma.sellerAccount.findUnique({ where: { stripeAccountId: fromApp } }) : null;
      const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } });
      accountId = fromApp && !taken ? fromApp : await createSellerConnectAccount({ sellerId: seller.id, userId: user.id, email: u.email });
      await prisma.sellerAccount.update({ where: { id: seller.id }, data: { stripeAccountId: accountId } });
    }
    const details = accountId === seller.stripeAccountId && d && !(d instanceof Error) ? d : await connectAccountDetails(accountId).catch(() => null);
    // Set up and nothing due: changes to bank or tax info happen in Stripe's own dashboard.
    if (details?.detailsSubmitted && !details.currentlyDue.length && !details.pastDue.length) return { mode, done: true, url: await connectDashboardLink(accountId) };
    const web = webOrigin();
    return { mode, done: false, url: await connectOnboardingLink(accountId, `${web}/settings/payouts?stripe=done`, `${web}/settings/payouts?stripe=retry`) };
  });

  /** Sign-in link to the seller's Stripe Express dashboard: bank account, payout schedule, tax forms. */
  app.post("/seller/payouts/dashboard", async (req) => {
    const { seller } = await requireSeller(req);
    if (payoutsMode() !== "stripe" || !seller.stripeAccountId) throw conflict("Stripe payouts aren't set up for this shop.");
    return { url: await connectDashboardLink(seller.stripeAccountId) };
  });
}

/** Plain words for Stripe's requirement codes (individual.verification.document → "Photo ID"). */
function requirementLabel(code: string) {
  if (code.includes("verification.document") || code.includes("verification.additional_document")) return "Photo ID";
  if (code.includes("external_account")) return "Bank account";
  if (code.includes("ssn") || code.includes("id_number") || code.includes("tax_id")) return "Tax ID (SSN or EIN)";
  if (code.includes("dob")) return "Date of birth";
  if (code.includes("address")) return "Address";
  if (code.includes("tos_acceptance")) return "Accept Stripe's terms";
  if (code.includes("phone")) return "Phone number";
  if (code.includes("business_profile")) return "Business details";
  if (code.includes("first_name") || code.includes("last_name")) return "Legal name";
  return "More details";
}
