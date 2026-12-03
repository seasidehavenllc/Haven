import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../db";
import { parse } from "../lib/validate";
import { blockedIds, staffRoleOf } from "./safety";

/**
 * Find people and shops by name, @username, business name or shop name.
 * Approved sellers and closer matches come first. Blocked people (either way) and closed accounts are left out.
 * Staff see everyone (blocks never apply to them), including suspended and banned accounts, so they can help.
 */
export async function searchRoutes(app: FastifyInstance) {
  app.get("/search/people", async (req) => {
    const q = parse(z.object({ q: z.string().trim().max(80).default(""), limit: z.coerce.number().int().min(1).max(50).default(20), sellersOnly: z.enum(["true", "false"]).default("false") }), req.query ?? {});
    const term = q.q.replace(/^@+/, "").trim();
    if (!term) return { users: [] };
    const [hidden, staff] = await Promise.all([blockedIds(req.user?.id), staffRoleOf(req.user?.id)]);
    const has = { contains: term, mode: "insensitive" as const };
    const approved = { status: "APPROVED" as const };
    const rows = await prisma.user.findMany({
      where: {
        ...(staff ? { status: { not: "DELETED" as const } } : { status: "ACTIVE" as const }),
        deletedAt: null,
        id: { notIn: hidden },
        ...(q.sellersOnly === "true" ? { seller: approved } : {}),
        OR: [
          { handle: has },
          { displayName: has },
          { seller: { ...approved, businessName: has } },
          { seller: { ...approved, storefront: { name: has } } },
        ],
      },
      take: 100,
      select: {
        id: true,
        handle: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        status: true,
        seller: { select: { status: true, businessName: true, storefront: { select: { name: true, slug: true } } } },
        _count: { select: { followers: true } },
      },
    });
    const t = term.toLowerCase();
    const rank = (s: string | null | undefined) => {
      const v = (s ?? "").toLowerCase();
      return v === t ? 0 : v.startsWith(t) ? 1 : v.split(/\s+/).some((w) => w.startsWith(t)) ? 2 : v.includes(t) ? 3 : 9;
    };
    const people = rows.map(({ seller, _count, status, ...u }) => {
      const shop = seller?.status === "APPROVED" ? seller : null;
      const score = Math.min(rank(u.handle), rank(u.displayName), rank(shop?.businessName), rank(shop?.storefront?.name));
      return { ...u, isSeller: !!shop, shopName: shop ? (shop.storefront?.name ?? shop.businessName) : null, storeSlug: shop?.storefront?.slug ?? null, followerCount: _count.followers, ...(staff ? { accountStatus: status } : {}), score };
    });
    people.sort((a, b) => a.score - b.score || Number(b.isSeller) - Number(a.isSeller) || b.followerCount - a.followerCount || a.handle.localeCompare(b.handle));
    const top = people.slice(0, q.limit);
    const mine = req.user ? await prisma.follow.findMany({ where: { followerId: req.user.id, followeeId: { in: top.map((p) => p.id) } }, select: { followeeId: true } }) : [];
    const followed = new Set(mine.map((m) => m.followeeId));
    return { users: top.map(({ score, ...p }) => ({ ...p, followedByMe: followed.has(p.id), isMe: req.user?.id === p.id })) };
  });
}
