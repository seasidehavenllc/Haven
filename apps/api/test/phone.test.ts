import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { client, getApp, register } from "./helpers";
import { normalizePhone, setSmsCodes } from "../src/lib/phone";

const codes = new Map<string, string>();
beforeAll(async () => {
  await getApp();
  setSmsCodes({
    async send(phone) {
      codes.set(phone, "123456");
    },
    async check(phone, code) {
      return codes.get(phone) === code;
    },
  });
});
afterAll(() => {
  setSmsCodes(undefined);
});
afterEach(() => vi.unstubAllEnvs());

const randomPhone = () => `(555) ${String(Math.floor(100 + Math.random() * 900))}-${String(Math.floor(1000 + Math.random() * 9000))}`;

describe("phone sign-in", () => {
  it("normalizes US numbers", () => {
    expect(normalizePhone("(555) 123-4567")).toBe("+15551234567");
    expect(normalizePhone("1 555 123 4567")).toBe("+15551234567");
    expect(normalizePhone("+44 7700 900123")).toBe("+447700900123");
    expect(() => normalizePhone("12")).toThrow();
  });

  it("texts a code, signs up a new number with a name and email, then signs the same person in", async () => {
    const anon = await client();
    const phone = randomPhone();
    const start = await anon("POST", "/auth/phone/start", { phone });
    expect(start.status).toBe(200);
    expect((await anon("POST", "/auth/phone/verify", { phone, code: "000000" })).status).toBe(401);

    const v = await anon("POST", "/auth/phone/verify", { phone, code: "123456" });
    expect(v.json).toMatchObject({ needsProfile: true });
    const email = `p_${randomUUID().slice(0, 8)}@test.dev`;
    const reg = await anon("POST", "/auth/phone/register", { phoneTicket: v.json.phoneTicket, displayName: "Sam Rivera", email });
    expect(reg.status).toBe(200);
    expect(reg.json).toMatchObject({ created: true, user: { displayName: "Sam Rivera" } });
    expect(reg.json.accessToken).toBeTruthy();
    // The ticket can't make a second account.
    expect((await anon("POST", "/auth/phone/register", { phoneTicket: v.json.phoneTicket, displayName: "X", email: `x${email}` })).status).toBe(409);

    await anon("POST", "/auth/phone/start", { phone });
    const again = await anon("POST", "/auth/phone/verify", { phone, code: "123456" });
    expect(again.json).toMatchObject({ created: false, user: { id: reg.json.user.id } });
  });

  it("refuses a taken email and a forged ticket", async () => {
    const anon = await client();
    const taken = await register();
    const phone = randomPhone();
    await anon("POST", "/auth/phone/start", { phone });
    const v = await anon("POST", "/auth/phone/verify", { phone, code: "123456" });
    expect((await anon("POST", "/auth/phone/register", { phoneTicket: v.json.phoneTicket, displayName: "A", email: `${taken.tag}@test.dev` })).status).toBe(409);
    expect((await anon("POST", "/auth/phone/register", { phoneTicket: "x".repeat(40), displayName: "A", email: "a@test.dev" })).status).toBe(401);
  });
});
