import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { client, getApp, register } from "./helpers";
import { normalizePhone, setSmsCodes } from "../src/lib/phone";
import { setFacebookClient } from "../src/lib/facebook";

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
  setFacebookClient(undefined);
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

describe("Facebook sign-in", () => {
  const configure = () => {
    vi.stubEnv("FACEBOOK_APP_ID", "123");
    vi.stubEnv("FACEBOOK_APP_SECRET", "shh");
  };
  const app = () => getApp();

  it("is off until configured, and only returns to the app or site", async () => {
    vi.stubEnv("FACEBOOK_APP_ID", "");
    const anon = await client();
    expect((await anon("GET", "/auth/providers")).json.facebook).toBe(false);
    expect((await anon("GET", "/auth/facebook/start?return=haven://auth")).status).toBe(503);
    configure();
    expect((await anon("GET", "/auth/providers")).json.facebook).toBe(true);
    expect((await anon("GET", "/auth/facebook/start?return=https://evil.example/x")).status).toBe(400);
  });

  it("runs the web sign-in and hands back a one-time ticket", async () => {
    configure();
    const fbId = randomUUID();
    const email = `fb_${fbId.slice(0, 8)}@test.dev`;
    setFacebookClient({ profileFromCode: async (code) => ({ id: fbId, name: "Jo Park", email: code === "good" ? email : null, picture: null }) });
    const a = await app();
    const start = await a.inject({ method: "GET", url: "/auth/facebook/start?return=haven://auth" });
    expect(start.statusCode).toBe(302);
    const dialog = new URL(start.headers.location as string);
    expect(dialog.host).toBe("www.facebook.com");
    const state = dialog.searchParams.get("state")!;

    const cb = await a.inject({ method: "GET", url: `/auth/facebook/callback?code=good&state=${encodeURIComponent(state)}` });
    const back = new URL((cb.headers.location as string).replace("haven://", "https://haven.app/"));
    const ticket = back.searchParams.get("fb_ticket")!;
    expect(ticket).toBeTruthy();
    const anon = await client();
    const fin = await anon("POST", "/auth/facebook/finish", { ticket });
    expect(fin.json).toMatchObject({ created: true, user: { displayName: "Jo Park" } });
    expect((await anon("POST", "/auth/facebook/finish", { ticket })).status).toBe(401);

    // No email shared: a friendly error comes back to the app instead of a ticket.
    setFacebookClient({ profileFromCode: async () => ({ id: randomUUID(), name: "No Mail", email: null, picture: null }) });
    const cb2 = await a.inject({ method: "GET", url: `/auth/facebook/callback?code=x&state=${encodeURIComponent(state)}` });
    expect(cb2.headers.location).toMatch(/^haven:\/\/auth\?fb_error=/);
    // A bad state never redirects anywhere.
    expect((await a.inject({ method: "GET", url: "/auth/facebook/callback?code=x&state=nope" })).statusCode).toBe(400);
  });
});
