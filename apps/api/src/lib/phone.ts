import { HttpError, badRequest, notConfigured } from "./errors";

/**
 * Text-message login codes, sent and checked by Twilio Verify. Twilio makes and stores the codes, limits
 * how often a number can be texted, and blocks SMS fraud, so we keep no codes ourselves.
 */
const ENV = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID"] as const;

export type SmsCodes = { send(phone: string): Promise<void>; check(phone: string, code: string): Promise<boolean> };

const twilio: SmsCodes = {
  async send(phone) {
    const r = await call("Verifications", { To: phone, Channel: "sms" });
    if (!r.ok) throw twilioError(r.status, await r.json().catch(() => ({})));
  },
  async check(phone, code) {
    const r = await call("VerificationCheck", { To: phone, Code: code });
    // 404 = no pending code for this number (expired, used, or too many tries).
    if (r.status === 404) return false;
    if (!r.ok) throw twilioError(r.status, await r.json().catch(() => ({})));
    return ((await r.json()) as { status?: string }).status === "approved";
  },
};

let override: SmsCodes | undefined;
/** Tests swap in a fake so no texts are sent. */
export function setSmsCodes(s: SmsCodes | undefined) {
  override = s;
}

export const phoneConfigured = () => !!override || ENV.every((k) => !!process.env[k]);

export function smsCodes(): SmsCodes {
  if (override) return override;
  if (!phoneConfigured()) throw notConfigured("Text-message sign-in", [...ENV]);
  return twilio;
}

function call(path: string, form: Record<string, string>) {
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  return fetch(`https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SERVICE_SID}/${path}`, {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  });
}

function twilioError(status: number, body: { code?: number; message?: string }) {
  // 60200 invalid number, 60203 too many sends, 60410 number blocked by fraud guard.
  if (body.code === 60200) return badRequest("That doesn't look like a mobile number.");
  if (body.code === 60203 || status === 429) return new HttpError(429, "rate_limited", "Too many codes sent to this number. Try again in a few minutes.");
  if (body.code === 60410 || body.code === 60605) return badRequest("We can't text that number. Sign in with email instead.");
  console.error("[phone] Twilio error", status, body.code, body.message);
  return new HttpError(502, "sms_failed", "We couldn't send a text right now. Try again, or sign in with email.");
}

/** "(555) 123-4567" or "555-123-4567" -> "+15551234567". Numbers without a country code are taken as US. */
export function normalizePhone(raw: string): string {
  const t = raw.trim();
  const digits = t.replace(/\D/g, "");
  let e164: string;
  if (t.startsWith("+")) e164 = `+${digits}`;
  else if (digits.length === 10) e164 = `+1${digits}`;
  else if (digits.length === 11 && digits.startsWith("1")) e164 = `+${digits}`;
  else e164 = `+${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(e164)) throw badRequest("Enter a valid phone number.");
  return e164;
}
