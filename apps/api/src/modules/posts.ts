import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { requireUser } from "../lib/auth";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { parse } from "../lib/validate";
import { notify } from "../notify";
import { blockedIds, isBlockedBetween } from "./safety";

/**
 * Posts: the home feed. Anyone can post text and a photo; sellers can attach one of their products or shows
 * so the post is shoppable. Replies, reposts and likes are rows with real counters. Blocked people never see
 * each other's posts, replies or reposts.
 */
const PAGE = 20;

const authorSelect = { id: true, handle: true, displayName: true, avatarUrl: true, seller: { select: { status: true } } } satisfies Prisma.UserSelect;
const cardInclude = {
  author: { select: authorSelect },
  product: { select: { id: true, title: true, status: true, media: { orderBy: { position: "asc" }, take: 1, select: { url: true } }, variants: { select: { priceCents: true, quantity: true } } } },
  stream: { select: { id: true, title: true, status: true, scheduledFor: true, startedAt: true } },
  replyTo: { select: { id: true, hidden: true, author: { select: { handle: true } } } },
} satisfies Prisma.PostInclude;
const postInclude = { ...cardInclude, repostOf: { include: cardInclude } } satisfies Prisma.PostInclude;
type Card = Prisma.PostGetPayload<{ include: typeof cardInclude }>;
type Row = Prisma.PostGetPayload<{ include: typeof postInclude }>;

const visible = (hidden: string[]): Prisma.PostWhereInput => ({ hidden: false, authorId: { notIn: hidden }, OR: [{ repostOfId: null }, { repostOf: { hidden: false, authorId: { notIn: hidden } } }] });

function card(p: Card, liked: Set<string>, reposted: Set<string>) {
  const { author, product, stream, replyTo, ...rest } = p;
  const prices = product?.variants.map((v) => v.priceCents) ?? [];
  return {
    ...rest,
    author: { id: author.id, handle: author.handle, displayName: author.displayName, avatarUrl: author.avatarUrl, isSeller: author.seller?.status === "APPROVED" },
    product:
      product && product.status === "ACTIVE"
        ? { id: product.id, title: product.title, imageUrl: product.media[0]?.url ?? null, priceCents: prices.length ? Math.min(...prices) : null, inStock: product.variants.some((v) => v.quantity > 0) }
        : null,
    stream,
    replyTo: replyTo && !replyTo.hidden ? { id: replyTo.id, handle: replyTo.author.handle } : null,
    likedByMe: liked.has(p.id),
    repostedByMe: reposted.has(p.id),
  };
}

/** Feed rows with per-viewer flags. A repost carries the original as `repostOf`; likes and reposts act on the original. */
async function present(rows: Row[], userId: string | null) {
  const ids = [...new Set(rows.flatMap((r) => [r.id, r.repostOfId].filter(Boolean) as string[]))];
  const [likes, reposts] = userId
    ? await Promise.all([
        prisma.postLike.findMany({ where: { userId, postId: { in: ids } }, select: { postId: true } }),
        prisma.post.findMany({ where: { authorId: userId, repostOfId: { in: ids } }, select: { repostOfId: true } }),
      ])
    : [[], []];
  const liked = new Set(likes.map((l) => l.postId));
  const reposted = new Set(reposts.map((r) => r.repostOfId!));
  return rows.map(({ repostOf, ...r }) => ({ ...card(r, liked, reposted), repostOf: repostOf ? card(repostOf, liked, reposted) : null }));
}

const fetchRows = (where: Prisma.PostWhereInput, take = PAGE, orderBy: Prisma.PostOrderByWithRelationInput = { createdAt: "desc" }) =>
  prisma.post.findMany({ where, orderBy, take, include: postInclude });

const page = (rows: { createdAt: Date }[]) => (rows.length === PAGE ? rows.at(-1)!.createdAt.toISOString() : null);

export async function postRoutes(app: FastifyInstance) {
  /** Post, or reply when `replyToId` is set. Needs text or a photo. */
  app.post("/posts", { config: { rateLimit: { max: 30, timeWindow: "10 minutes" } } }, async (req) => {
    const u = requireUser(req);
    const b = parse(
      z.object({
        body: z.string().trim().max(500).default(""),
        imageUrl: z.string().trim().url().max(1000).nullable().optional(),
        productId: z.string().max(100).nullable().optional(),
        streamId: z.string().max(100).nullable().optional(),
        replyToId: z.string().max(100).nullable().optional(),
      }),
      req.body ?? {},
    );
    if (!b.body && !b.imageUrl && !b.productId && !b.streamId) throw badRequest("Write something or add a photo");
    const sellerId = b.productId || b.streamId ? (await prisma.sellerAccount.findUnique({ where: { userId: u.id }, select: { id: true, status: true } })) : null;
    if (b.productId) {
      const p = await prisma.product.findFirst({ where: { id: b.productId, status: "ACTIVE" }, select: { sellerId: true } });
      if (!p) throw badRequest("That product isn't for sale");
      if (sellerId && p.sellerId !== sellerId.id) throw forbidden("Sellers can only attach their own products");
    }
    if (b.streamId) {
      const s = await prisma.livestream.findUnique({ where: { id: b.streamId }, select: { sellerId: true, status: true } });
      if (!s || s.status === "ENDED") throw badRequest("That show isn't on");
      if (s.sellerId !== sellerId?.id) throw forbidden("You can only share your own shows");
    }
    let parent: { id: string; authorId: string } | null = null;
    if (b.replyToId) {
      parent = await prisma.post.findFirst({ where: { id: b.replyToId, hidden: false, repostOfId: null }, select: { id: true, authorId: true } });
      if (!parent) throw notFound("Post");
      if (await isBlockedBetween(u.id, parent.authorId)) throw forbidden("You can't reply to this post");
    }
    const post = await prisma.$transaction(async (tx) => {
      const post = await tx.post.create({ data: { authorId: u.id, body: b.body, imageUrl: b.imageUrl ?? null, productId: b.productId ?? null, streamId: b.streamId ?? null, replyToId: parent?.id ?? null }, include: postInclude });
      if (parent) await tx.post.update({ where: { id: parent.id }, data: { replyCount: { increment: 1 } } });
      return post;
    });
    if (parent && parent.authorId !== u.id)
      await notify({ userId: parent.authorId, type: "post.reply", title: `${post.author.displayName} replied to your post`, body: b.body.slice(0, 120) || null, link: `/posts/${post.id}`, data: { postId: post.id } });
    return (await present([post], u.id))[0];
  });

  /**
   * Home feed. `following`: posts and reposts from people you follow and you, newest first.
   * `foryou`: everyone's recent posts ranked by likes, replies and reposts over age.
   * The first page also lists who's live now, people you follow first.
   */
  app.get("/feed", async (req) => {
    const q = parse(z.object({ tab: z.enum(["foryou", "following"]).default("foryou"), before: z.string().datetime().optional(), page: z.coerce.number().int().min(0).max(50).default(0) }), req.query ?? {});
    const userId = req.user?.id ?? null;
    const hidden = await blockedIds(userId);
    const first = !q.before && q.page === 0;
    const live = first ? await liveNow(userId, hidden) : undefined;
    if (q.tab === "following") {
      if (!userId) return { posts: [], next: null, live };
      const rows = await fetchRows({
        AND: [visible(hidden), { OR: [{ authorId: userId }, { author: { followers: { some: { followerId: userId } } } }] }],
        replyToId: null,
        ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}),
      });
      const next = page(rows);
      return { posts: await present(rows, userId), next: next ? { before: next } : null, live };
    }
    const ranked = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Post"
      WHERE hidden = false AND "replyToId" IS NULL AND "repostOfId" IS NULL
        AND "createdAt" > now() - interval '30 days'
        AND NOT ("authorId" = ANY(${hidden}::text[]))
      ORDER BY ("likeCount" * 2 + "replyCount" * 3 + "repostCount" * 4 + 1)
               / power(extract(epoch from (now() - "createdAt")) / 3600 + 2, 1.4) DESC, "createdAt" DESC
      OFFSET ${q.page * PAGE} LIMIT ${PAGE}`;
    const rows = await fetchRows({ id: { in: ranked.map((r) => r.id) } });
    const order = new Map(ranked.map((r, i) => [r.id, i]));
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return { posts: await present(rows, userId), next: ranked.length === PAGE ? { page: q.page + 1 } : null, live };
  });

  /** One post with the post it replies to and its replies, oldest reply first. */
  app.get("/posts/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    const userId = req.user?.id ?? null;
    const hidden = await blockedIds(userId);
    const p = await prisma.post.findFirst({ where: { id, ...visible(hidden) }, include: postInclude });
    if (!p) throw notFound("Post");
    const [parent, replies] = await Promise.all([
      p.replyToId ? prisma.post.findFirst({ where: { id: p.replyToId, ...visible(hidden) }, include: postInclude }) : null,
      prisma.post.findMany({ where: { replyToId: p.id, ...visible(hidden) }, orderBy: { createdAt: "asc" }, take: 200, include: postInclude }),
    ]);
    const [post, ...rest] = await present([p, ...(parent ? [parent] : []), ...replies], userId);
    return { post, parent: parent ? rest[0] : null, replies: parent ? rest.slice(1) : rest };
  });

  /** Someone's posts. `posts`: posts and reposts. `replies`: their replies. `media`: posts with a photo. `likes`: what they liked. */
  app.get("/users/:handle/posts", async (req) => {
    const q = parse(z.object({ filter: z.enum(["posts", "replies", "media", "likes"]).default("posts"), before: z.string().datetime().optional() }), req.query ?? {});
    const user = await prisma.user.findUnique({ where: { handle: (req.params as { handle: string }).handle }, select: { id: true } });
    if (!user) throw notFound("User");
    const userId = req.user?.id ?? null;
    if (userId && (await isBlockedBetween(userId, user.id))) return { posts: [], next: null };
    const hidden = await blockedIds(userId);
    const before = q.before ? { lt: new Date(q.before) } : undefined;
    if (q.filter === "likes") {
      const likes = await prisma.postLike.findMany({ where: { userId: user.id, post: visible(hidden), ...(before ? { createdAt: before } : {}) }, orderBy: { createdAt: "desc" }, take: PAGE, include: { post: { include: postInclude } } });
      return { posts: await present(likes.map((l) => l.post), userId), next: page(likes) ? { before: page(likes) } : null };
    }
    const where: Prisma.PostWhereInput = {
      ...visible(hidden),
      authorId: user.id,
      ...(q.filter === "posts" ? { replyToId: null } : q.filter === "replies" ? { replyToId: { not: null } } : { imageUrl: { not: null }, repostOfId: null }),
      ...(before ? { createdAt: before } : {}),
    };
    const rows = await fetchRows(where);
    const next = page(rows);
    return { posts: await present(rows, userId), next: next ? { before: next } : null };
  });

  /** Delete your own post. Its replies stay. */
  app.delete("/posts/:id", async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const p = await prisma.post.findFirst({ where: { id, authorId: u.id, hidden: false } });
    if (!p) throw notFound("Post");
    await prisma.$transaction(async (tx) => {
      if (p.repostOfId) {
        await tx.post.delete({ where: { id } });
        await tx.post.update({ where: { id: p.repostOfId }, data: { repostCount: { decrement: 1 } } });
        return;
      }
      await tx.post.update({ where: { id }, data: { hidden: true } });
      if (p.replyToId) await tx.post.update({ where: { id: p.replyToId }, data: { replyCount: { decrement: 1 } } });
    });
    return { ok: true };
  });

  // Likes and reposts act on the original post. Repeats are no-ops.
  app.post("/posts/:id/like", async (req) => {
    const u = requireUser(req);
    const p = await original(req.params as { id: string }, u.id);
    const added = await prisma.$transaction(async (tx) => {
      const n = await tx.$executeRaw`INSERT INTO "PostLike" ("postId", "userId") VALUES (${p.id}, ${u.id}) ON CONFLICT DO NOTHING`;
      if (n) await tx.post.update({ where: { id: p.id }, data: { likeCount: { increment: 1 } } });
      return n > 0;
    });
    if (added && p.authorId !== u.id) {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { displayName: true } });
      await notify({ userId: p.authorId, type: "post.like", title: `${me.displayName} liked your post`, body: p.body.slice(0, 80) || null, link: `/posts/${p.id}`, data: { postId: p.id, userId: u.id } });
    }
    return { liked: true, likeCount: (await prisma.post.findUniqueOrThrow({ where: { id: p.id }, select: { likeCount: true } })).likeCount };
  });
  app.delete("/posts/:id/like", async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const target = (await prisma.post.findUnique({ where: { id }, select: { repostOfId: true } }))?.repostOfId ?? id;
    await prisma.$transaction(async (tx) => {
      const n = await tx.postLike.deleteMany({ where: { postId: target, userId: u.id } });
      if (n.count) await tx.post.update({ where: { id: target }, data: { likeCount: { decrement: n.count } } });
    });
    const p = await prisma.post.findUnique({ where: { id: target }, select: { likeCount: true } });
    return { liked: false, likeCount: p?.likeCount ?? 0 };
  });

  app.post("/posts/:id/repost", async (req) => {
    const u = requireUser(req);
    const p = await original(req.params as { id: string }, u.id);
    const added = await prisma.$transaction(async (tx) => {
      const n = await tx.$executeRaw`INSERT INTO "Post" ("id", "authorId", "repostOfId") VALUES (${randomUUID()}, ${u.id}, ${p.id}) ON CONFLICT DO NOTHING`;
      if (n) await tx.post.update({ where: { id: p.id }, data: { repostCount: { increment: 1 } } });
      return n > 0;
    });
    if (added && p.authorId !== u.id) {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { displayName: true } });
      await notify({ userId: p.authorId, type: "post.repost", title: `${me.displayName} reposted your post`, body: p.body.slice(0, 80) || null, link: `/posts/${p.id}`, data: { postId: p.id, userId: u.id } });
    }
    return { reposted: true, repostCount: (await prisma.post.findUniqueOrThrow({ where: { id: p.id }, select: { repostCount: true } })).repostCount };
  });
  app.delete("/posts/:id/repost", async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const target = (await prisma.post.findUnique({ where: { id }, select: { repostOfId: true } }))?.repostOfId ?? id;
    await prisma.$transaction(async (tx) => {
      const n = await tx.post.deleteMany({ where: { authorId: u.id, repostOfId: target } });
      if (n.count) await tx.post.update({ where: { id: target }, data: { repostCount: { decrement: n.count } } });
    });
    const p = await prisma.post.findUnique({ where: { id: target }, select: { repostCount: true } });
    return { reposted: false, repostCount: p?.repostCount ?? 0 };
  });

  /**
   * Who to follow: people followed by people you follow first, then popular sellers, then popular people.
   * Leaves out you, people you already follow, blocked people and closed accounts.
   */
  app.get("/people/suggested", async (req) => {
    const q = parse(z.object({ limit: z.coerce.number().int().min(1).max(50).default(30), sellersOnly: z.enum(["true", "false"]).default("false") }), req.query ?? {});
    const userId = req.user?.id ?? null;
    const hidden = await blockedIds(userId);
    const followed = userId ? (await prisma.follow.findMany({ where: { followerId: userId }, select: { followeeId: true } })).map((f) => f.followeeId) : [];
    const skip = [...hidden, ...followed, ...(userId ? [userId] : [])];
    const sellerOnly = q.sellersOnly === "true" ? { seller: { status: "APPROVED" as const } } : {};
    const base = { status: "ACTIVE" as const, deletedAt: null, id: { notIn: skip }, ...sellerOnly };
    const friendsOf = followed.length
      ? await prisma.follow.groupBy({ by: ["followeeId"], where: { followerId: { in: followed }, followee: base }, _count: { followeeId: true }, orderBy: { _count: { followeeId: "desc" } }, take: q.limit })
      : [];
    const mutual = new Map(friendsOf.map((f) => [f.followeeId, f._count.followeeId]));
    const popular = await prisma.user.findMany({
      where: { ...base, id: { notIn: [...skip, ...mutual.keys()] } },
      orderBy: [{ followers: { _count: "desc" } }, { createdAt: "desc" }],
      take: q.limit * 2,
      select: { id: true },
    });
    const ids = [...mutual.keys(), ...popular.map((p) => p.id)];
    const people = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, handle: true, displayName: true, avatarUrl: true, bio: true, seller: { select: { status: true } }, _count: { select: { followers: true } } },
    });
    const rank = (p: (typeof people)[number]) => (mutual.has(p.id) ? 0 : p.seller?.status === "APPROVED" ? 1 : 2);
    people.sort((a, b) => rank(a) - rank(b) || (mutual.get(b.id) ?? 0) - (mutual.get(a.id) ?? 0) || b._count.followers - a._count.followers);
    return {
      users: people.slice(0, q.limit).map(({ seller, _count, ...p }) => ({ ...p, isSeller: seller?.status === "APPROVED", followerCount: _count.followers, followedByMutuals: mutual.get(p.id) ?? 0, followedByMe: false, isMe: false })),
    };
  });
}

/** The post a like or repost lands on: the original when given a repost. */
async function original({ id }: { id: string }, userId: string) {
  const p = await prisma.post.findFirst({ where: { id, hidden: false }, select: { id: true, authorId: true, body: true, repostOf: { select: { id: true, authorId: true, body: true, hidden: true } } } });
  const target = p?.repostOf ?? p;
  if (!target || (p?.repostOf && p.repostOf.hidden)) throw notFound("Post");
  if (await isBlockedBetween(userId, target.authorId)) throw forbidden("You can't interact with this post");
  return target;
}

/** Sellers live right now, the ones you follow first. */
async function liveNow(userId: string | null, hidden: string[]) {
  const streams = await prisma.livestream.findMany({
    where: { status: "LIVE", seller: { status: "APPROVED", userId: { notIn: hidden } } },
    orderBy: { startedAt: "desc" },
    take: 30,
    select: { id: true, title: true, startedAt: true, seller: { select: { userId: true, user: { select: { handle: true, displayName: true, avatarUrl: true } } } } },
  });
  const mine = userId ? new Set((await prisma.follow.findMany({ where: { followerId: userId, followeeId: { in: streams.map((s) => s.seller.userId) } }, select: { followeeId: true } })).map((f) => f.followeeId)) : new Set<string>();
  return streams
    .map((s) => ({ id: s.id, title: s.title, startedAt: s.startedAt, followed: mine.has(s.seller.userId), host: s.seller.user }))
    .sort((a, b) => Number(b.followed) - Number(a.followed));
}
