import type { FastifyInstance } from "fastify";
import { LoginInput, RegisterInput } from "@haven/shared";
import { prisma } from "../db";
import { hashPassword, issueSession, requireUser, sha256, verifyPassword, signAccessToken } from "../lib/auth";
import { HttpError, badRequest, conflict, unauthorized } from "../lib/errors";
import { normalizePhone, phoneConfigured, smsCodes } from "../lib/phone";
import { facebook, facebookConfigured, facebookDialogUrl } from "../lib/facebook";
import { env, isProd } from "../env";
import { SignJWT, jwtVerify } from "jose";
import { randomUUID } from "node:crypto";
import { socialConfigured, verifySocialToken } from "../lib/social";
import { z } from "zod";
import { parse } from "../lib/validate";
import { audit } from "../lib/audit";

export const publicUser = (u: { id: string; handle: string; displayName: string; avatarUrl: string | null; roles: string[] }) => ({
  id: u.id,
  handle: u.handle,
  displayName: u.displayName,
  avatarUrl: u.avatarUrl,
  roles: u.roles,
});

export async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.post("/auth/register", strict, async (req) => {
    const input = parse(RegisterInput, req.body);
    const exists = await prisma.user.findFirst({ where: { OR: [{ email: input.email.toLowerCase() }, { handle: input.handle }] } });
    if (exists) throw conflict("Email or handle is already in use");
    const roles = input.role === "BUYER" ? ["BUYER"] : ["BUYER", input.role];
    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        handle: input.handle,
        displayName: input.displayName,
        passwordHash: await hashPassword(input.password),
        roles: roles as any,
      },
    });
    await audit(prisma, { actorId: user.id, action: "auth.register", ip: req.ip });
    const tokens = await issueSession(user.id, { ua: req.headers["user-agent"], ip: req.ip });
    return { user: publicUser(user), ...tokens };
  });

  app.post("/auth/login", strict, async (req) => {
    const input = parse(LoginInput, req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    // Same error + constant-ish work whether or not the user exists.
    const ok = user?.passwordHash ? await verifyPassword(input.password, user.passwordHash) : await verifyPassword(input.password, "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
    if (!user || !ok) throw unauthorized("Incorrect email or password");
    if (user.status !== "ACTIVE") throw unauthorized("This account is not active");
    await audit(prisma, { actorId: user.id, action: "auth.login", ip: req.ip });
    const tokens = await issueSession(user.id, { ua: req.headers["user-agent"], ip: req.ip });
    return { user: publicUser(user), ...tokens };
  });

  /** Rotating refresh: old token is revoked; reuse of a revoked token revokes all sessions. */
  app.post("/auth/refresh", strict, async (req) => {
    const { refreshToken } = (req.body ?? {}) as { refreshToken?: string };
    if (!refreshToken) throw unauthorized();
    const s = await prisma.session.findUnique({ where: { refreshTokenHash: sha256(refreshToken) } });
    if (!s) throw unauthorized();
    if (s.revokedAt) {
      await prisma.session.updateMany({ where: { userId: s.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(prisma, { actorId: s.userId, action: "auth.refresh_reuse_detected", ip: req.ip });
      throw unauthorized();
    }
    if (s.expiresAt < new Date()) throw unauthorized();
    const owner = await prisma.user.findUnique({ where: { id: s.userId }, select: { status: true } });
    if (owner?.status !== "ACTIVE") throw unauthorized("This account is not active");
    await prisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return issueSession(s.userId, { ua: req.headers["user-agent"], ip: req.ip });
  });

  app.post("/auth/logout", async (req) => {
    const { refreshToken } = (req.body ?? {}) as { refreshToken?: string };
    if (refreshToken) await prisma.session.updateMany({ where: { refreshTokenHash: sha256(refreshToken) }, data: { revokedAt: new Date() } });
    return { ok: true };
  });

  app.get("/me", async (req) => {
    const u = requireUser(req);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: u.id },
      include: { seller: { include: { storefront: true, subscription: { include: { plan: true } } } }, sellerApplication: { select: { status: true, decisionNote: true } } },
    });
    // Live chat arrives over the socket, so the apps hide these people's messages themselves.
    const blocks = await prisma.userBlock.findMany({ where: { OR: [{ blockerId: u.id }, { blockedId: u.id }] }, select: { blockerId: true, blockedId: true } });
    return {
      user: { ...publicUser(user), email: user.email, bio: user.bio, coverUrl: user.coverUrl, hasPassword: !!user.passwordHash, staffRole: user.status === "ACTIVE" ? user.staffRole : null },
      /** The approved-seller check: true only when staff approved this person to sell and go live. */
      canSell: user.seller?.status === "APPROVED",
      sellerApplication: user.sellerApplication,
      blockedUserIds: [...new Set(blocks.map((b) => (b.blockerId === u.id ? b.blockedId : b.blockerId)))],
      seller: user.seller
        ? {
            id: user.seller.id,
            businessName: user.seller.businessName,
            status: user.seller.status,
            aiDisabled: user.seller.aiDisabled,
            storefront: user.seller.storefront,
            plan: user.seller.subscription ? { key: user.seller.subscription.plan.key, name: user.seller.subscription.plan.name, periodEnd: user.seller.subscription.currentPeriodEnd } : null,
          }
        : null,
    };
  });

  /**
   * Sign in with Apple or Google. The client sends the provider's ID token; we verify it, then sign in
   * the linked account, link a verified email to the existing account, or create a new account.
   */
  for (const provider of ["apple", "google"] as const) {
    app.post(`/auth/${provider}`, strict, async (req) => {
      const body = parse(
        z.object({
          idToken: z.string().min(20).max(8000),
          nonce: z.string().max(200).optional(),
          // Apple only sends the name to the app, once, on the first sign-in.
          name: z.string().trim().max(80).optional(),
          role: z.enum(["BUYER", "SELLER"]).default("BUYER"),
        }),
        req.body,
      );
      const id = await verifySocialToken(provider, body.idToken, body.nonce);
      const { user, created } = await signInWithIdentity({ ...id, name: body.name || id.name }, body.role, req.ip);
      const tokens = await issueSession(user.id, { ua: req.headers["user-agent"], ip: req.ip });
      return { user: publicUser(user), created, ...tokens };
    });
  }

  // ── Phone: text a code (Twilio Verify), then sign in. A new number finishes with a name and email. ──

  app.post("/auth/phone/start", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req) => {
    const { phone } = parse(z.object({ phone: z.string().min(7).max(30) }), req.body);
    const e164 = normalizePhone(phone);
    await smsCodes().send(e164);
    return { ok: true, phone: e164 };
  });

  app.post("/auth/phone/verify", strict, async (req) => {
    const body = parse(z.object({ phone: z.string().min(7).max(30), code: z.string().trim().regex(/^\d{4,10}$/, "Enter the code from the text") }), req.body);
    const phone = normalizePhone(body.phone);
    if (!(await smsCodes().check(phone, body.code))) throw unauthorized("That code is wrong or has expired");
    const linked = await prisma.oAuthAccount.findUnique({ where: { provider_providerId: { provider: "phone", providerId: phone } }, include: { user: true } });
    if (!linked) {
      // A new number: the app asks for a name and email, then calls /auth/phone/register with this ticket.
      return { needsProfile: true, phone, phoneTicket: await signTicket({ purpose: "phone-signup", phone }, "20m") };
    }
    if (linked.user.status !== "ACTIVE") throw unauthorized("This account is not active");
    await audit(prisma, { actorId: linked.user.id, action: "auth.phone.login", ip: req.ip });
    const tokens = await issueSession(linked.user.id, { ua: req.headers["user-agent"], ip: req.ip });
    return { user: publicUser(linked.user), created: false, ...tokens };
  });

  app.post("/auth/phone/register", strict, async (req) => {
    const body = parse(
      z.object({
        phoneTicket: z.string().min(20).max(2000),
        displayName: z.string().trim().min(1).max(80),
        email: z.string().trim().email().max(200),
        role: z.enum(["BUYER", "SELLER"]).default("BUYER"),
      }),
      req.body,
    );
    const t = await readTicket(body.phoneTicket, "phone-signup");
    const phone = String(t.phone);
    const email = body.email.toLowerCase();
    if (await prisma.oAuthAccount.findUnique({ where: { provider_providerId: { provider: "phone", providerId: phone } } })) throw conflict("This number already has an account. Sign in with it instead.");
    if (await prisma.user.findUnique({ where: { email } })) throw conflict("That email already has an account. Sign in with email instead.");
    const user = await prisma.user.create({
      data: {
        email,
        handle: await freeHandle(body.displayName),
        displayName: body.displayName,
        roles: (body.role === "SELLER" ? ["BUYER", "SELLER"] : ["BUYER"]) as any,
        oauthAccounts: { create: { provider: "phone", providerId: phone } },
      },
    });
    await audit(prisma, { actorId: user.id, action: "auth.phone.register", ip: req.ip });
    const tokens = await issueSession(user.id, { ua: req.headers["user-agent"], ip: req.ip });
    return { user: publicUser(user), created: true, ...tokens };
  });

  // ── Facebook: a server-run web sign-in. The app or site opens /start; we hand back a one-time ticket. ──

  const fbRedirect = () => `${env.PUBLIC_API_URL.replace(/\/+$/, "")}/auth/facebook/callback`;
  /** Only send people back to the Haven app or the Haven website. */
  const allowedReturn = (url: string) => {
    if (/^haven:\/\//.test(url)) return true;
    if (!isProd && /^exp:\/\//.test(url)) return true;
    try {
      const origin = new URL(url).origin;
      return env.WEB_ORIGIN.split(",").some((o) => o.trim().replace(/\/+$/, "") === origin);
    } catch {
      return false;
    }
  };
  const withParams = (url: string, params: Record<string, string>) => `${url}${url.includes("?") ? "&" : "?"}${new URLSearchParams(params)}`;

  app.get("/auth/facebook/start", async (req, reply) => {
    const q = parse(z.object({ return: z.string().max(500), role: z.enum(["BUYER", "SELLER"]).default("BUYER") }), req.query);
    if (!allowedReturn(q.return)) throw badRequest("Unknown return address");
    facebook();
    const state = await signTicket({ purpose: "fb-state", ret: q.return, role: q.role }, "10m");
    return reply.redirect(facebookDialogUrl(fbRedirect(), state));
  });

  app.get("/auth/facebook/callback", async (req, reply) => {
    const q = (req.query ?? {}) as { code?: string; state?: string; error?: string };
    let ret: string;
    let role: "BUYER" | "SELLER";
    try {
      const st = await readTicket(String(q.state ?? ""), "fb-state");
      ret = String(st.ret);
      role = st.role === "SELLER" ? "SELLER" : "BUYER";
      if (!allowedReturn(ret)) throw new Error("bad return");
    } catch {
      throw badRequest("This sign-in link has expired. Go back to Haven and try again.");
    }
    // Pressing Cancel on Facebook's page.
    if (!q.code) return reply.redirect(withParams(ret, { fb_error: q.error === "access_denied" ? "cancelled" : "Facebook sign-in didn't finish." }));
    try {
      const p = await facebook().profileFromCode(q.code, fbRedirect());
      // Facebook only shares an email the person has confirmed with them.
      const { user, created } = await signInWithIdentity({ provider: "facebook", sub: p.id, email: p.email, emailVerified: !!p.email, name: p.name, picture: p.picture }, role, req.ip);
      const ticket = await signTicket({ purpose: "fb-login", uid: user.id, created }, "3m", randomUUID());
      return reply.redirect(withParams(ret, { fb_ticket: ticket }));
    } catch (e: any) {
      return reply.redirect(withParams(ret, { fb_error: e instanceof HttpError ? e.message : "Facebook sign-in didn't finish." }));
    }
  });

  app.post("/auth/facebook/finish", strict, async (req) => {
    const { ticket } = parse(z.object({ ticket: z.string().min(20).max(2000) }), req.body);
    const t = await readTicket(ticket, "fb-login");
    // One use only.
    if (!t.jti || usedTickets.has(t.jti)) throw unauthorized("This sign-in was already used. Please try again.");
    usedTickets.set(t.jti, Date.now() + 5 * 60_000);
    for (const [k, exp] of usedTickets) if (exp < Date.now()) usedTickets.delete(k);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: String(t.uid) } });
    if (user.status !== "ACTIVE") throw unauthorized("This account is not active");
    const tokens = await issueSession(user.id, { ua: req.headers["user-agent"], ip: req.ip });
    return { user: publicUser(user), created: !!t.created, ...tokens };
  });

  app.get("/auth/providers", async () => ({
    apple: socialConfigured("apple"),
    google: socialConfigured("google"),
    facebook: facebookConfigured(),
    phone: phoneConfigured(),
  }));

  // Exposed for tests / token refresh after role change.
  app.post("/auth/token", async (req) => {
    const u = requireUser(req);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { seller: true } });
    return { accessToken: await signAccessToken({ id: user.id, roles: user.roles, sellerId: user.seller?.id ?? null }) };
  });
}

const ticketKey = new TextEncoder().encode(env.JWT_SECRET);
const usedTickets = new Map<string, number>();

/** Short-lived signed notes between sign-in steps (a verified phone number, a Facebook result). */
function signTicket(claims: Record<string, unknown>, ttl: string, jti?: string) {
  const j = new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(ttl).setAudience("haven-auth-ticket");
  return (jti ? j.setJti(jti) : j).sign(ticketKey);
}
async function readTicket(token: string, purpose: string) {
  try {
    const { payload } = await jwtVerify(token, ticketKey, { algorithms: ["HS256"], audience: "haven-auth-ticket" });
    if (payload.purpose !== purpose) throw new Error("wrong purpose");
    return payload;
  } catch {
    throw unauthorized("This sign-in step expired. Please start again.");
  }
}

type Identity = { provider: string; sub: string; email: string | null; emailVerified: boolean; name: string | null; picture: string | null };
const providerName = (p: string) => ({ apple: "Apple", google: "Google", facebook: "Facebook" })[p] ?? p;

/** Sign in the account linked to this provider identity, link it by verified email, or create one. */
async function signInWithIdentity(id: Identity, role: "BUYER" | "SELLER", ip: string) {
  const provider = id.provider;
  let created = false;
  let user = (await prisma.oAuthAccount.findUnique({ where: { provider_providerId: { provider, providerId: id.sub } }, include: { user: true } }))?.user ?? null;
  if (!user) {
    // Only a provider-verified email may attach to an existing account.
    const byEmail = id.emailVerified && id.email ? await prisma.user.findUnique({ where: { email: id.email } }) : null;
    if (byEmail) {
      user = byEmail;
      await prisma.oAuthAccount.create({ data: { userId: user.id, provider, providerId: id.sub } });
      await audit(prisma, { actorId: user.id, action: `auth.${provider}.link`, ip });
    } else {
      if (!id.email) throw badRequest(`Your ${providerName(provider)} account didn't share an email address. Sign up with email or phone instead.`);
      if (!id.emailVerified) throw badRequest("That email address isn't verified with your provider yet.");
      const name = id.name || id.email.split("@")[0]!;
      user = await prisma.user.create({
        data: {
          email: id.email,
          handle: await freeHandle(name),
          displayName: name.slice(0, 80),
          avatarUrl: id.picture,
          roles: (role === "SELLER" ? ["BUYER", "SELLER"] : ["BUYER"]) as any,
          oauthAccounts: { create: { provider, providerId: id.sub } },
        },
      });
      created = true;
      await audit(prisma, { actorId: user.id, action: `auth.${provider}.register`, ip });
    }
  }
  if (user.status !== "ACTIVE") throw unauthorized("This account is not active");
  await audit(prisma, { actorId: user.id, action: `auth.${provider}.login`, ip });
  return { user, created };
}

/** A unique handle from a name or email, e.g. "Riley Shaw" -> "rileyshaw" or "rileyshaw_4821". */
async function freeHandle(from: string) {
  let base = from.toLowerCase().normalize("NFKD").replace(/[^a-z0-9_]/g, "").slice(0, 24);
  if (base.length < 3) base = `user${base}`;
  for (let i = 0; i < 6; i++) {
    const h = i === 0 ? base : `${base}_${Math.floor(1000 + Math.random() * 9000)}`;
    if (!(await prisma.user.findUnique({ where: { handle: h } }))) return h;
  }
  return `${base.slice(0, 16)}_${Date.now().toString(36)}`;
}
