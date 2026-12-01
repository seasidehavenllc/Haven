import { describe, it, expect, beforeAll } from "vitest";
import { getApp, buyer, seller, client } from "./helpers";
import { prisma } from "../src/db";

beforeAll(async () => {
  await getApp();
});

describe("people and seller search", () => {
  it("finds people by @username, name, business or shop name, sellers first", async () => {
    const s = await seller();
    const b = await buyer();
    await prisma.user.update({ where: { id: b.userId }, data: { displayName: `Shop ${s.tag} fan` } });
    const anon = await client();
    const byHandle = await anon("GET", `/search/people?q=@u_${s.tag}`);
    expect(byHandle.status).toBe(200);
    expect(byHandle.json.users[0]).toMatchObject({ id: s.userId, isSeller: true, shopName: `Shop ${s.tag}`, storeSlug: `shop-${s.tag}` });
    const byShop = await anon("GET", `/search/people?q=${encodeURIComponent(`shop ${s.tag}`)}`);
    expect(byShop.json.users.map((u: any) => u.id)).toEqual([s.userId, b.userId]);
    const sellersOnly = await anon("GET", `/search/people?q=${encodeURIComponent(`shop ${s.tag}`)}&sellersOnly=true`);
    expect(sellersOnly.json.users.map((u: any) => u.id)).toEqual([s.userId]);
    expect((await anon("GET", "/search/people?q=")).json.users).toEqual([]);
  });

  it("marks who you follow and hides blocked and closed accounts", async () => {
    const me = await buyer();
    const friend = await buyer();
    const blocked = await buyer();
    const closed = await buyer();
    await prisma.user.updateMany({ where: { id: { in: [friend.userId, blocked.userId, closed.userId] } }, data: { displayName: `Zed ${me.tag}` } });
    await prisma.user.update({ where: { id: closed.userId }, data: { status: "SUSPENDED" } });
    expect((await me.call("POST", `/users/${friend.userId}/follow`)).status).toBe(200);
    await prisma.userBlock.create({ data: { blockerId: blocked.userId, blockedId: me.userId } });
    const r = await me.call("GET", `/search/people?q=${encodeURIComponent(`zed ${me.tag}`)}`);
    expect(r.json.users).toEqual([expect.objectContaining({ id: friend.userId, followedByMe: true, isMe: false })]);
  });
});
