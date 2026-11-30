import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db";
import { requireSeller, requireUser } from "../lib/auth";
import { conflict, forbidden, notFound } from "../lib/errors";
import { parse } from "../lib/validate";
import { notify } from "../notify";

/**
 * Buyer reviews. Only someone who bought an item can review it, once per order line,
 * after the order has shipped. Sellers can answer each review publicly. Moderators can
 * hide a review after a report (Admin → Reports), which removes it from every count.
 */

/** An order can be reviewed once it's on its way or delivered. Manual shipments may never reach DELIVERED. */
export const REVIEWABLE = ["SHIPPED", "DELIVERED"] as const;
const PAGE = 20;

const publicReview = {
  id: true,
  rating: true,
  body: true,
  sellerReply: true,
  sellerRepliedAt: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { handle: true, displayName: true, avatarUrl: true } },
  product: { select: { id: true, title: true } },
  orderItem: { select: { titleSnapshot: true } },
} satisfies Prisma.ReviewSelect;

/** Average, count and how many of each star, over visible reviews only. */
export async function ratingSummary(where: Prisma.ReviewWhereInput) {
  const rows = await prisma.review.groupBy({ by: ["rating"], where: { ...where, hidden: false }, _count: true });
  const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let total = 0;
  for (const r of rows) {
    breakdown[r.rating as 1] = r._count;
    count += r._count;
    total += r.rating * r._count;
  }
  return { average: count ? Math.round((total / count) * 10) / 10 : null, count, breakdown };
}

async function page(where: Prisma.ReviewWhereInput, q: unknown) {
  const { page: n, stars } = parse(z.object({ page: z.coerce.number().int().min(0).max(100).default(0), stars: z.coerce.number().int().min(1).max(5).optional() }), q ?? {});
  const [summary, reviews] = await Promise.all([
    ratingSummary(where),
    prisma.review.findMany({ where: { ...where, hidden: false, ...(stars ? { rating: stars } : {}) }, select: publicReview, orderBy: { createdAt: "desc" }, skip: n * PAGE, take: PAGE }),
  ]);
  return { summary, reviews, next: reviews.length === PAGE ? { page: n + 1 } : null };
}

export async function reviewRoutes(app: FastifyInstance) {
  /** Public: reviews of one product. */
  app.get("/products/:id/reviews", async (req) => page({ productId: (req.params as { id: string }).id }, req.query));

  /** Public: every review of a seller's products, by the seller's handle. */
  app.get("/users/:handle/reviews", async (req) => {
    const u = await prisma.user.findUnique({ where: { handle: (req.params as { handle: string }).handle }, select: { seller: { select: { id: true } } } });
    if (!u?.seller) throw notFound("Seller");
    return page({ product: { sellerId: u.seller.id } }, req.query);
  });

  /** Buyer: write or edit the review for one line of an order. */
  app.post("/reviews", { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } }, async (req) => {
    const u = requireUser(req);
    const b = parse(z.object({ orderItemId: z.string().min(1), rating: z.number().int().min(1).max(5), body: z.string().trim().max(1000).default("") }), req.body);
    const item = await prisma.orderItem.findUnique({
      where: { id: b.orderItemId },
      select: { titleSnapshot: true, order: { select: { buyerId: true, status: true, seller: { select: { userId: true } } } }, variant: { select: { productId: true } }, review: { select: { id: true } } },
    });
    if (!item || item.order.buyerId !== u.id) throw notFound("Order item");
    if (!(REVIEWABLE as readonly string[]).includes(item.order.status)) throw conflict("You can review this once your order has shipped");
    const review = await prisma.review.upsert({
      where: { orderItemId: b.orderItemId },
      create: { orderItemId: b.orderItemId, productId: item.variant.productId, userId: u.id, rating: b.rating, body: b.body },
      update: { rating: b.rating, body: b.body },
      select: publicReview,
    });
    if (!item.review)
      await notify({
        userId: item.order.seller.userId,
        type: "review.new",
        title: `New ${b.rating}★ review`,
        body: b.body ? `"${b.body.slice(0, 120)}" on ${item.titleSnapshot}` : item.titleSnapshot,
        link: `/p/${item.variant.productId}`,
        data: { reviewId: review.id },
      });
    return review;
  });

  app.delete("/reviews/:id", async (req) => {
    const u = requireUser(req);
    const n = await prisma.review.deleteMany({ where: { id: (req.params as { id: string }).id, userId: u.id } });
    if (!n.count) throw notFound("Review");
    return { ok: true };
  });

  /** Seller: their reviews, newest first, to read and answer. */
  app.get("/seller/reviews", async (req) => {
    const { seller } = await requireSeller(req);
    return page({ product: { sellerId: seller.id } }, req.query);
  });

  /** Seller: answer a review publicly. An empty reply removes it. */
  app.post("/seller/reviews/:id/reply", { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } }, async (req) => {
    const { seller } = await requireSeller(req);
    const b = parse(z.object({ body: z.string().trim().max(1000) }), req.body);
    const r = await prisma.review.findUnique({ where: { id: (req.params as { id: string }).id }, select: { userId: true, productId: true, hidden: true, sellerReply: true, product: { select: { sellerId: true, title: true } } } });
    if (!r || r.hidden) throw notFound("Review");
    if (r.product.sellerId !== seller.id) throw forbidden("You can only answer reviews of your own products");
    const review = await prisma.review.update({
      where: { id: (req.params as { id: string }).id },
      data: b.body ? { sellerReply: b.body, sellerRepliedAt: new Date() } : { sellerReply: null, sellerRepliedAt: null },
      select: publicReview,
    });
    if (b.body && !r.sellerReply) await notify({ userId: r.userId, type: "review.reply", title: "The seller answered your review", body: b.body.slice(0, 140), link: `/p/${r.productId}` });
    return review;
  });
}
