import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../db";
import { requireUser } from "../lib/auth";
import { conflict, notFound } from "../lib/errors";
import { parse } from "../lib/validate";
import { notify } from "../notify";
import { blockedIds, isBlockedBetween } from "./safety";

const PERSON = { id: true, handle: true, displayName: true, avatarUrl: true } as const;

async function person(handle: string) {
  const p = await prisma.user.findFirst({ where: { handle, status: "ACTIVE" }, select: PERSON });
  if (!p) throw notFound("User");
  return p;
}

/** One-to-one messages between people. Blocks stop them both ways. */
export async function messageRoutes(app: FastifyInstance) {
  // Inbox: the latest message with each person, newest first, with how many are unread.
  app.get("/messages", async (req) => {
    const u = requireUser(req);
    const hidden = new Set(await blockedIds(u.id));
    const recent = await prisma.directMessage.findMany({
      where: { OR: [{ senderId: u.id }, { recipientId: u.id }] },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, body: true, createdAt: true, readAt: true, senderId: true, recipientId: true },
    });
    const latest = new Map<string, (typeof recent)[number]>();
    for (const m of recent) {
      const other = m.senderId === u.id ? m.recipientId : m.senderId;
      if (!hidden.has(other) && !latest.has(other)) latest.set(other, m);
    }
    const ids = [...latest.keys()];
    const [people, unread] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: PERSON }),
      prisma.directMessage.groupBy({ by: ["senderId"], where: { recipientId: u.id, readAt: null, senderId: { in: ids } }, _count: { _all: true } }),
    ]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const unreadBy = new Map(unread.map((r) => [r.senderId, r._count._all]));
    return ids
      .filter((id) => byId.has(id))
      .map((id) => {
        const m = latest.get(id)!;
        return { user: byId.get(id)!, last: { body: m.body, createdAt: m.createdAt, mine: m.senderId === u.id }, unread: unreadBy.get(id) ?? 0 };
      });
  });

  // The conversation with one person. Opening it marks their messages read.
  app.get("/messages/:handle", async (req) => {
    const u = requireUser(req);
    const other = await person((req.params as { handle: string }).handle);
    const blocked = await isBlockedBetween(u.id, other.id);
    const messages = blocked
      ? []
      : await prisma.directMessage.findMany({
          where: { OR: [{ senderId: u.id, recipientId: other.id }, { senderId: other.id, recipientId: u.id }] },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: { id: true, body: true, createdAt: true, senderId: true, readAt: true },
        });
    if (!blocked) await prisma.directMessage.updateMany({ where: { senderId: other.id, recipientId: u.id, readAt: null }, data: { readAt: new Date() } });
    return { user: other, blocked, messages: messages.reverse().map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt, mine: m.senderId === u.id, readAt: m.readAt })) };
  });

  app.post("/messages/:handle", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req) => {
    const u = requireUser(req);
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
    const other = await person((req.params as { handle: string }).handle);
    if (other.id === u.id) throw conflict("You can't message yourself");
    if (await isBlockedBetween(u.id, other.id)) throw conflict("You can't message this person");
    const m = await prisma.directMessage.create({ data: { senderId: u.id, recipientId: other.id, body }, select: { id: true, body: true, createdAt: true } });
    const me = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { displayName: true, handle: true } });
    await notify({ userId: other.id, type: "social.message", title: me.displayName, body: body.length > 120 ? `${body.slice(0, 117)}...` : body, link: `/messages/${me.handle}`, data: { userId: u.id } });
    return { ...m, mine: true, readAt: null };
  });
}
