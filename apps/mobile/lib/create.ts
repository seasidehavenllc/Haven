import { router } from "expo-router";
import type { Me } from "./hooks";
import { choose } from "./safety";

/**
 * What the raised + in the tab bar does. Approved sellers pick Go live, List an item or Post (Sell covers
 * going live and listing). Everyone else can post, or start a seller application.
 */
export async function openCreate(me: Me | null) {
  if (!me) return router.push("/login");
  if (me.canSell) {
    const i = await choose("Create", ["Go live", "List an item", "Post"]);
    if (i === 0 || i === 1) router.push("/sell");
    if (i === 2) router.push("/post/new");
    return;
  }
  const i = await choose("Create", ["Post", "Become a seller"]);
  if (i === 0) router.push("/post/new");
  if (i === 1) router.push("/sell");
}
