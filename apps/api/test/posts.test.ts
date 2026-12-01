import { describe, it, expect, beforeAll } from "vitest";
import { getApp, buyer, seller, product, client } from "./helpers";
import { prisma } from "../src/db";

beforeAll(async () => {
  await getApp();
});

describe("posts and the home feed", () => {
  it("posts, replies, likes and reposts with real counts and notifications", async () => {
    const s = await seller();
    const fan = await buyer();
    const item = await product(s);
    expect((await s.call("POST", "/posts", {})).status).toBe(400);
    const post = await s.call("POST", "/posts", { body: "New pallet just dropped", productId: item.id });
    expect(post.status).toBe(200);
    expect(post.json).toMatchObject({ body: "New pallet just dropped", author: { id: s.userId, isSeller: true }, product: { id: item.id, priceCents: 2500, inStock: true } });
    const id = post.json.id;

    // A shopper can't attach someone else's show, and a seller can't attach another seller's product.
    const other = await seller();
    expect((await other.call("POST", "/posts", { body: "hi", productId: item.id })).status).toBe(403);

    const reply = await fan.call("POST", "/posts", { body: "How many units?", replyToId: id });
    expect(reply.json.replyTo).toEqual({ id, handle: `u_${s.tag}` });
    expect((await fan.call("POST", `/posts/${id}/like`)).json).toEqual({ liked: true, likeCount: 1 });
    expect((await fan.call("POST", `/posts/${id}/like`)).json.likeCount).toBe(1);
    expect((await fan.call("POST", `/posts/${id}/repost`)).json).toEqual({ reposted: true, repostCount: 1 });
    expect((await fan.call("POST", `/posts/${id}/repost`)).json.repostCount).toBe(1);

    const detail = await fan.call("GET", `/posts/${id}`);
    expect(detail.json.post).toMatchObject({ likeCount: 1, replyCount: 1, repostCount: 1, likedByMe: true, repostedByMe: true });
    expect(detail.json.replies.map((r: any) => r.id)).toEqual([reply.json.id]);

    const types = (await prisma.notification.findMany({ where: { userId: s.userId }, select: { type: true } })).map((n) => n.type).sort();
    expect(types).toEqual(["post.like", "post.reply", "post.repost"]);

    // The fan's profile shows the repost; replies are on their own tab.
    const fanPosts = await fan.call("GET", `/users/u_${fan.tag}/posts`);
    expect(fanPosts.json.posts[0]).toMatchObject({ repostOf: { id, likedByMe: true } });
    expect((await fan.call("GET", `/users/u_${fan.tag}/posts?filter=replies`)).json.posts.map((p: any) => p.id)).toEqual([reply.json.id]);
    expect((await fan.call("GET", `/users/u_${fan.tag}/posts?filter=likes`)).json.posts.map((p: any) => p.id)).toEqual([id]);

    // Liking the repost likes the original; undoing works the same way.
    expect((await fan.call("DELETE", `/posts/${fanPosts.json.posts[0].id}/like`)).json).toEqual({ liked: false, likeCount: 0 });
    expect((await fan.call("DELETE", `/posts/${id}/repost`)).json).toEqual({ reposted: false, repostCount: 0 });

    // Deleting a reply takes it off the count.
    expect((await fan.call("DELETE", `/posts/${reply.json.id}`)).status).toBe(200);
    expect((await fan.call("GET", `/posts/${id}`)).json).toMatchObject({ post: { replyCount: 0 }, replies: [] });
    expect((await s.call("DELETE", `/posts/${reply.json.id}`)).status).toBe(404);
  });

  it("shows people you follow on Following, ranks For you, and lists who is live", async () => {
    const s = await seller();
    const me = await buyer();
    const stranger = await buyer();
    const mine = await s.call("POST", "/posts", { body: `following-${s.tag}` });
    await stranger.call("POST", "/posts", { body: `stranger-${s.tag}` });
    await me.call("POST", `/users/${s.userId}/follow`);
    const stream = await prisma.livestream.create({ data: { sellerId: s.sellerId, title: "Pallet night", mode: "HUMAN", status: "LIVE", startedAt: new Date() } });

    const following = await me.call("GET", "/feed?tab=following");
    expect(following.json.posts.map((p: any) => p.body)).toEqual([`following-${s.tag}`]);
    expect(following.json.live[0]).toMatchObject({ id: stream.id, followed: true, host: { handle: `u_${s.tag}` } });

    await stranger.call("POST", `/posts/${mine.json.id}/like`);
    const forYou = await (await client())("GET", "/feed");
    expect(forYou.json.posts.map((p: any) => p.id)).toContain(mine.json.id);
    await prisma.livestream.update({ where: { id: stream.id }, data: { status: "ENDED" } });
  });

  it("hides blocked people's posts and suggests people to follow", async () => {
    const me = await buyer();
    const friend = await buyer();
    const friendOfFriend = await seller();
    const blocker = await buyer();
    await me.call("POST", `/users/${friend.userId}/follow`);
    await friend.call("POST", `/users/${friendOfFriend.userId}/follow`);
    const p = await blocker.call("POST", "/posts", { body: "you can't see this" });
    await prisma.userBlock.create({ data: { blockerId: blocker.userId, blockedId: me.userId } });
    expect((await me.call("GET", `/posts/${p.json.id}`)).status).toBe(404);
    expect((await me.call("POST", `/posts/${p.json.id}/like`)).status).toBe(403);
    expect((await me.call("POST", "/posts", { body: "hey", replyToId: p.json.id })).status).toBe(403);

    const s = await me.call("GET", "/people/suggested");
    expect(s.json.users[0]).toMatchObject({ id: friendOfFriend.userId, isSeller: true, followedByMutuals: 1 });
    const ids = s.json.users.map((u: any) => u.id);
    expect(ids).not.toContain(friend.userId);
    expect(ids).not.toContain(blocker.userId);
    expect(ids).not.toContain(me.userId);
  });

  it("lets people report a post but not their own", async () => {
    const author = await buyer();
    const reporter = await buyer();
    const p = await author.call("POST", "/posts", { body: "spam spam" });
    expect((await reporter.call("POST", "/reports", { targetType: "post", targetId: p.json.id, reason: "Spam" })).status).toBe(200);
    expect((await author.call("POST", "/reports", { targetType: "post", targetId: p.json.id, reason: "Spam" })).status).toBe(400);
  });
});

describe("follower lists", () => {
  it("can list only the sellers among someone's followers", async () => {
    const me = await buyer();
    const s = await seller();
    const b = await buyer();
    await s.call("POST", `/users/${me.userId}/follow`);
    await b.call("POST", `/users/${me.userId}/follow`);
    const all = await me.call("GET", `/users/u_${me.tag}/followers`);
    expect(all.json.total).toBe(2);
    const sellers = await me.call("GET", `/users/u_${me.tag}/followers?sellers=true`);
    expect(sellers.json).toMatchObject({ total: 1, users: [{ id: s.userId, isSeller: true }] });
  });
});
