import { router } from "expo-router";
import { api } from "@/lib/api";

/**
 * Follow or unfollow with the change shown right away: `set` flips it on screen first and back if the request fails.
 * Returns the error to show, if any.
 */
export async function toggleFollow(signedIn: boolean, userId: string, on: boolean, set: (v: boolean) => void): Promise<unknown> {
  if (!signedIn) return void router.push("/login");
  set(on);
  try {
    await api(`/users/${userId}/follow`, { method: on ? "POST" : "DELETE" });
  } catch (e) {
    set(!on);
    return e;
  }
}

/** 1234 -> "1.2K". */
export const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K` : String(n));
