"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, saveTokens } from "@/lib/api";
import { ErrorNote } from "./ui";
import { HavenMark } from "./HavenMark";
import { SocialButtons, type Providers } from "./SocialButtons";

type Step = "phone" | "code" | "profile" | "email" | "register";

/**
 * The welcome / sign-in screen. Phone first (we text a code), with email and password, Apple, Google and
 * Facebook as the other ways in. A new phone number finishes with a name and email.
 */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [providers, setProviders] = useState<Providers | null>(null);
  const [step, setStep] = useState<Step>(mode === "register" ? "register" : "phone");
  const [form, setForm] = useState({ phone: "", code: "", email: "", password: "", displayName: "", handle: "", role: "BUYER" });
  const [ticket, setTicket] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [err, setErr] = useState<any>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    api<Providers>("/auth/providers")
      .then((p) => {
        setProviders(p);
        if (!p.phone) setStep((s) => (s === "phone" ? "email" : s));
      })
      .catch(() => setProviders({ apple: false, google: false, facebook: false, phone: false }));
  }, []);

  const done = (r: { created?: boolean }) => {
    try {
      localStorage.setItem("haven.welcomed", "1");
    } catch {}
    router.push(r.created && form.role === "SELLER" ? "/sell" : next);
  };

  // Coming back from Facebook's sign-in page.
  useEffect(() => {
    const t = params.get("fb_ticket");
    const e = params.get("fb_error");
    if (e && e !== "cancelled") setErr(new Error(e));
    if (!t) return;
    api<any>("/auth/facebook/finish", { body: { ticket: t } })
      .then((r) => (saveTokens(r), done(r)))
      .catch(setErr);
  }, []);

  const go = (s: Step) => {
    setErr(null);
    setNote("");
    setStep(s);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const r = await api<{ phone: string }>("/auth/phone/start", { body: { phone: form.phone } });
      setSentTo(r.phone);
      setForm((f) => ({ ...f, code: "" }));
      if (step === "code") setNote("We sent a new code.");
      else setStep("code");
    });

  const verify = () =>
    run(async () => {
      const r = await api<any>("/auth/phone/verify", { body: { phone: sentTo, code: form.code.trim() } });
      if (r.needsProfile) {
        setTicket(r.phoneTicket);
        setStep("profile");
      } else (saveTokens(r), done(r));
    });

  const finishProfile = () =>
    run(async () => {
      const r = await api<any>("/auth/phone/register", { body: { phoneTicket: ticket, displayName: form.displayName.trim(), email: form.email.trim(), role: form.role } });
      saveTokens(r);
      done(r);
    });

  const emailSubmit = () =>
    run(async () => {
      const reg = step === "register";
      const r = await api<any>(`/auth/${reg ? "register" : "login"}`, { body: reg ? { email: form.email, password: form.password, displayName: form.displayName, handle: form.handle, role: form.role } : { email: form.email, password: form.password } });
      saveTokens(r);
      done({ created: reg });
    });

  const phoneOn = !!providers?.phone;
  const head = {
    phone: ["Welcome back", "We'll text you a code to sign in."],
    code: ["Check your texts", `Enter the code we sent to ${pretty(sentTo)}.`],
    profile: ["You're almost in", "Add your name and email to finish your Haven account."],
    email: ["Welcome back", "Sign in with your email and password."],
    register: ["Join Haven", "Shop live drops from real sellers, or start selling yourself."],
  }[step];
  const linkCls = "block w-full text-center text-sm font-semibold text-brand-light hover:underline";

  return (
    <div className="mx-auto max-w-sm pt-4">
      <div className="rounded-3xl border border-line bg-card/50 px-6 py-8 shadow-[0_20px_80px_rgba(20,154,184,0.12)]">
        {(step === "code" || step === "profile" || ((step === "email" || step === "register") && phoneOn)) && (
          <button type="button" onClick={() => go("phone")} aria-label="Back" className="-mt-2 mb-2 text-muted hover:text-ink">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          </button>
        )}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full border border-brand-light/35 bg-brand/10 text-brand-light">
            <HavenMark size={44} />
          </div>
          <h1 className="font-display text-3xl font-bold">{head[0]}</h1>
          <p className="mt-1 text-sm text-muted">{head[1]}</p>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === "phone") sendCode();
            else if (step === "code") verify();
            else if (step === "profile") finishProfile();
            else emailSubmit();
          }}
        >
          {(step === "register" || step === "profile") && (
            <div className="grid grid-cols-2 gap-2">
              {[
                ["BUYER", "I want to shop"],
                ["SELLER", "I want to sell"],
              ].map(([v, l]) => (
                <button type="button" key={v} onClick={() => setForm({ ...form, role: v! })} className={`btn-ghost py-3 ${form.role === v ? "border-brand bg-brand/10" : ""}`}>
                  {l}
                </button>
              ))}
            </div>
          )}

          {step === "phone" && (
            <>
              <label className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand-light" aria-hidden><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
                <span className="sr-only">Phone number</span>
                <input className="w-full bg-transparent text-base outline-none placeholder:text-muted" type="tel" autoComplete="tel" placeholder="Phone number" value={form.phone} onChange={set("phone")} autoFocus />
              </label>
              <ErrorNote error={err} />
              <button className="btn-primary w-full py-3 text-base" disabled={busy || form.phone.replace(/\D/g, "").length < 10}>{busy ? "Sending…" : "Text me a code"}</button>
              <button type="button" className={linkCls} onClick={() => go("email")}>Sign in with email instead</button>
            </>
          )}

          {step === "code" && (
            <>
              <input
                className="w-full rounded-2xl border border-line bg-card py-4 text-center text-3xl font-bold tracking-[0.5em] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="••••••"
                aria-label="Code from the text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                autoFocus
              />
              {note && <p className="text-center text-sm text-ok">{note}</p>}
              <ErrorNote error={err} />
              <button className="btn-primary w-full py-3 text-base" disabled={busy || form.code.length < 4}>{busy ? "Checking…" : "Sign in"}</button>
              <div className="flex justify-center gap-6">
                <button type="button" className="text-sm font-semibold text-brand-light hover:underline" onClick={sendCode}>Resend code</button>
                <button type="button" className="text-sm font-semibold text-brand-light hover:underline" onClick={() => go("phone")}>Change number</button>
              </div>
            </>
          )}

          {step === "profile" && (
            <>
              <div>
                <label className="label" htmlFor="dn">Name</label>
                <input id="dn" className="input" value={form.displayName} onChange={set("displayName")} autoComplete="name" required autoFocus />
              </div>
              <div>
                <label className="label" htmlFor="email">Email</label>
                <input id="email" className="input" type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
              </div>
              <ErrorNote error={err} />
              <button className="btn-primary w-full py-3 text-base" disabled={busy}>{busy ? "One moment…" : "Create account"}</button>
            </>
          )}

          {(step === "email" || step === "register") && (
            <>
              {step === "register" && (
                <>
                  <div>
                    <label className="label" htmlFor="dn">Name</label>
                    <input id="dn" className="input" value={form.displayName} onChange={set("displayName")} required />
                  </div>
                  <div>
                    <label className="label" htmlFor="handle">Username</label>
                    <input id="handle" className="input" value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} required minLength={3} />
                  </div>
                </>
              )}
              <div>
                <label className="label" htmlFor="email">Email</label>
                <input id="email" className="input" type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
              </div>
              <div>
                <label className="label" htmlFor="pw">Password</label>
                <input id="pw" className="input" type="password" autoComplete={step === "email" ? "current-password" : "new-password"} value={form.password} onChange={set("password")} required minLength={step === "register" ? 10 : 1} />
                {step === "register" && <p className="mt-1 text-xs text-muted">At least 10 characters.</p>}
              </div>
              <ErrorNote error={err} />
              <button className="btn-primary w-full py-3 text-base" disabled={busy}>{busy ? "One moment…" : step === "email" ? "Sign in" : "Create account"}</button>
              {phoneOn && (
                <button type="button" className={linkCls} onClick={() => go("phone")}>
                  {step === "email" ? "Sign in with phone instead" : "Sign up with phone instead"}
                </button>
              )}
            </>
          )}
        </form>

        {step !== "code" && step !== "profile" && (
          <p className="mt-5 text-center text-sm text-muted">
            {step === "register" ? "Already have an account? " : "New to Haven? "}
            <button type="button" className="font-semibold text-brand-light hover:underline" onClick={() => go(step === "register" ? (phoneOn ? "phone" : "email") : "register")}>
              {step === "register" ? "Sign in" : "Create account"}
            </button>
          </p>
        )}

        {step !== "code" && step !== "profile" && (
          <div className="mt-5">
            <SocialButtons providers={providers} role={form.role as "BUYER" | "SELLER"} next={next} onDone={done} />
          </div>
        )}

        <p className="mt-6 text-center text-xs text-muted">
          By continuing you agree to Haven&rsquo;s <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy policy</Link>. Haven has zero tolerance for objectionable content or abusive people.
        </p>
      </div>
      <p className="mt-5 text-center text-sm">
        <Link
          href={next}
          className="text-muted hover:text-ink"
          onClick={() => {
            try {
              localStorage.setItem("haven.welcomed", "1");
            } catch {}
          }}
        >
          Just browsing? Look around first →
        </Link>
      </p>
    </div>
  );
}

function pretty(e164: string) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}
