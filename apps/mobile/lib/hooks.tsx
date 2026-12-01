import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { io, type Socket } from "socket.io-client";
import { api, accessToken, API_URL, ApiError, onAuthChange } from "./api";

export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(!!path);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

export type Me = {
  user: { id: string; handle: string; displayName: string; avatarUrl?: string | null; coverUrl?: string | null; bio?: string | null; roles: string[]; email: string; hasPassword?: boolean; staffRole?: "OWNER" | "MANAGER" | "SUPPORT" | null };
  /** People this account blocked or was blocked by. Their content is hidden both ways. */
  blockedUserIds?: string[];
  /** The approved-seller check: true only when Haven approved this person to sell and go live. */
  canSell?: boolean;
  sellerApplication?: { status: "DRAFT" | "SUBMITTED" | "NEEDS_INFO" | "APPROVED" | "REJECTED"; decisionNote: string | null } | null;
  seller: null | { id: string; businessName: string; status?: string; storefront: { slug: string; name: string; description?: string | null; shippingPolicy?: string | null; returnPolicy?: string | null; logoUrl?: string | null; bannerUrl?: string | null } | null; plan: { key: string; name: string } | null; aiDisabled: boolean };
};

type MeState = {
  me: Me | null;
  /** True once we know whether someone is signed in. */
  ready: boolean;
  /** Set when a saved sign-in couldn't be checked after retrying for a while (not when it was rejected). */
  offline: Error | null;
  reload: () => Promise<void>;
};
const MeCtx = createContext<MeState>({ me: null, ready: false, offline: null, reload: async () => {} });

const ME_KEY = "haven.me";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** No answer, a timeout, or the server still starting (5xx/429): worth asking again. */
const transient = (e: unknown) => !(e instanceof ApiError) || e.status >= 500 || e.status === 429;

/**
 * Opening the app never waits on the server when someone is already signed in: the last known account is
 * read from the device and the app opens right away, then /me refreshes it in the background (quietly
 * retrying while the server wakes up). The splash only blocks when there's nothing saved to show.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState<Error | null>(null);
  const meRef = useRef<Me | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const show = (m: Me | null) => {
    meRef.current = m;
    setMe(m);
  };

  const fetchMe = useCallback(async () => {
    if (!(await accessToken())) {
      show(null);
      setOffline(null);
      setReady(true);
      void SecureStore.deleteItemAsync(ME_KEY).catch(() => {});
      return;
    }
    // Nothing on screen yet: use the saved account so the app opens immediately.
    if (!meRef.current) {
      try {
        const raw = await SecureStore.getItemAsync(ME_KEY);
        if (raw) {
          show(JSON.parse(raw) as Me);
          setReady(true);
        }
      } catch {}
    }
    // Keep asking for about a minute and a half, backing off, so a server that's waking up never shows an error.
    const deadline = Date.now() + 90_000;
    for (let attempt = 0; ; attempt++) {
      try {
        const fresh = await api<Me>("/me", { timeoutMs: 30_000 });
        show(fresh);
        setOffline(null);
        setReady(true);
        void SecureStore.setItemAsync(ME_KEY, JSON.stringify(fresh)).catch(() => {});
        break;
      } catch (e) {
        if (!transient(e)) {
          // A rejected sign-in (401/403) means signed out.
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            show(null);
            void SecureStore.deleteItemAsync(ME_KEY).catch(() => {});
          }
          setOffline(null);
          setReady(true);
          break;
        }
        if (Date.now() >= deadline) {
          // Only matters when there was no saved account to open with; otherwise the app is already in use.
          setOffline(e as Error);
          break;
        }
        await sleep(Math.min(1500 * 2 ** attempt, 10_000));
      }
    }
    resetSocket();
  }, []);

  // One check at a time: a tap on Try again or a sign-in during a check waits for it, then runs once more if needed.
  const load = useCallback(async () => {
    while (inflight.current) await inflight.current.catch(() => {});
    const p = fetchMe();
    inflight.current = p;
    try {
      await p;
    } finally {
      inflight.current = null;
    }
  }, [fetchMe]);

  useEffect(() => {
    load();
    return onAuthChange(() => void load());
  }, [load]);
  return <MeCtx.Provider value={{ me, ready, offline, reload: load }}>{children}</MeCtx.Provider>;
}
export const useMe = () => useContext(MeCtx);

let shared: Socket | null = null;
/** Reconnect so the server sees the new token; listeners and room re-joins (on "connect") carry over. */
function resetSocket() {
  shared?.disconnect().connect();
}
function socket() {
  // Token is read lazily on each (re)connect so a fresh login is picked up.
  shared ??= io(API_URL, { auth: (cb) => void accessToken().then((token) => cb({ token })), transports: ["websocket"] });
  return shared;
}

/** Subscribe to a realtime room. All writes still go through REST; the socket only delivers updates. */
export function useRealtime(room: string | null, handlers: Record<string, (p: any) => void>, opts?: { host?: boolean }) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const s = socket();
    const fns = Object.keys(ref.current).map((e) => [e, (p: any) => ref.current[e]?.(p)] as const);
    fns.forEach(([e, f]) => s.on(e, f));
    const join = () => room && s.emit("subscribe", room, opts ?? {});
    join();
    s.on("connect", join);
    return () => {
      if (room) s.emit("unsubscribe", room);
      s.off("connect", join);
      fns.forEach(([e, f]) => s.off(e, f));
    };
  }, [room]);
}
