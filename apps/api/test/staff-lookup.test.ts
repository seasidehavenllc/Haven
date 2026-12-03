import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "../src/db";
import { admin, buyer, getApp } from "./helpers";

beforeAll(async () => {
  await getApp();
});

async function asStaff(role: "MANAGER" | "SUPPORT") {
  const p = await buyer();
  await prisma.user.update({ where: { id: p.userId }, data: { staffRole: role } });
  return p;
}

describe("staff can't be blocked, and can look anyone up", () => {
  it("refuses blocking a staff member, and staff can't block people", async () => {
    const owner = await admin();
    const support = await asStaff("SUPPORT");
    const person = await buyer();
    const r = await person.call("POST", `/users/u_${owner.tag}/block`);
    expect(r.status).toBe(403);
    expect((await person.call("POST", `/users/u_${support.tag}/block`)).status).toBe(403);
    expect((await support.call("POST", `/users/u_${person.tag}/block`)).status).toBe(403);
    expect((await person.call("GET", `/users/u_${owner.tag}`)).json).toMatchObject({ isStaff: true, blocked: false });
    expect((await owner.call("GET", `/users/u_${person.tag}`)).json).toMatchObject({ isStaff: false, accountStatus: "ACTIVE" });
    // Regular people don't see account status.
    expect((await person.call("GET", `/users/u_${owner.tag}`)).json.accountStatus).toBeUndefined();
  });

  it("ignores blocks made before someone joined staff", async () => {
    const person = await buyer();
    const later = await buyer();
    expect((await person.call("POST", `/users/u_${later.tag}/block`)).status).toBe(200);
    expect((await later.call("GET", "/search/people?q=" + person.tag)).json.users).toHaveLength(0);
    await prisma.user.update({ where: { id: later.userId }, data: { staffRole: "MANAGER" } });
    expect((await person.call("GET", "/me")).json.blockedUserIds).toEqual([]);
    expect((await later.call("GET", "/search/people?q=" + person.tag)).json.users).toHaveLength(1);
    expect((await later.call("GET", `/users/u_${person.tag}`)).json).toMatchObject({ blocked: false, blockedByMe: false });
    expect((await later.call("POST", `/users/${person.userId}/follow`)).status).toBe(200);
  });

  it("staff search finds suspended accounts; others don't", async () => {
    const support = await asStaff("SUPPORT");
    const person = await buyer();
    const target = await buyer();
    await prisma.user.update({ where: { id: target.userId }, data: { status: "SUSPENDED" } });
    const found = (await support.call("GET", "/search/people?q=" + target.tag)).json.users;
    expect(found).toHaveLength(1);
    expect(found[0].accountStatus).toBe("SUSPENDED");
    expect((await person.call("GET", "/search/people?q=" + target.tag)).json.users).toHaveLength(0);
  });
});
