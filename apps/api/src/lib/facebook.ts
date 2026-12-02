import { HttpError, notConfigured } from "./errors";

/**
 * Facebook Login. Unlike Apple and Google, Facebook gives no ID token we can check offline, so the
 * server runs the whole web sign-in: the app or site opens /auth/facebook/start, Facebook sends the
 * person back to /auth/facebook/callback with a code, and we swap that code for their profile using
 * the app secret, which never leaves the server.
 */
const GRAPH = "https://graph.facebook.com/v21.0";
export const FACEBOOK_ENV = ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"];

export type FacebookProfile = { id: string; name: string | null; email: string | null; picture: string | null };
export type FacebookClient = { profileFromCode(code: string, redirectUri: string): Promise<FacebookProfile> };

const graph: FacebookClient = {
  async profileFromCode(code, redirectUri) {
    const q = new URLSearchParams({ client_id: process.env.FACEBOOK_APP_ID!, client_secret: process.env.FACEBOOK_APP_SECRET!, redirect_uri: redirectUri, code });
    const t = await fetch(`${GRAPH}/oauth/access_token?${q}`);
    const tok = (await t.json().catch(() => ({}))) as { access_token?: string };
    if (!t.ok || !tok.access_token) throw failed();
    const me = await fetch(`${GRAPH}/me?${new URLSearchParams({ fields: "id,name,email,picture.width(400).height(400)", access_token: tok.access_token })}`);
    const p = (await me.json().catch(() => ({}))) as { id?: string; name?: string; email?: string; picture?: { data?: { url?: string; is_silhouette?: boolean } } };
    if (!me.ok || !p.id) throw failed();
    return { id: p.id, name: p.name ?? null, email: p.email?.toLowerCase() ?? null, picture: p.picture?.data?.is_silhouette ? null : (p.picture?.data?.url ?? null) };
  },
};

let override: FacebookClient | undefined;
/** Tests swap in a fake so no calls go to Facebook. */
export function setFacebookClient(c: FacebookClient | undefined) {
  override = c;
}

export const facebookConfigured = () => FACEBOOK_ENV.every((k) => !!process.env[k]);

export function facebook(): FacebookClient {
  if (!facebookConfigured()) throw notConfigured("Continue with Facebook", FACEBOOK_ENV);
  return override ?? graph;
}

export const facebookDialogUrl = (redirectUri: string, state: string) =>
  `https://www.facebook.com/v21.0/dialog/oauth?${new URLSearchParams({ client_id: process.env.FACEBOOK_APP_ID!, redirect_uri: redirectUri, state, scope: "public_profile,email", response_type: "code" })}`;

const failed = () => new HttpError(401, "invalid_token", "Facebook sign-in didn't go through. Please try again.");
