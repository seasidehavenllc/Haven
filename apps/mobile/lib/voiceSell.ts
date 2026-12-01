import { useEffect, useRef, type MutableRefObject } from "react";
import { formatMoney, parseSellCommand, type SellCommand } from "@haven/shared";
import { api } from "@/lib/api";
import { friendlyError } from "@/components/ui";
import type { HostCamera } from "@/components/LiveVideo";
import { listenLive, liveVoiceAvailable } from "@/modules/haven-frame-grab";

export { liveVoiceAvailable };

/** How long the host can pause after the price before the item is listed. */
const SETTLE_MS = 1300;
/** How long to wait for a price after "item sell" before giving up. */
const PRICE_WAIT_MS = 10_000;

type Pending = { session: number; count: number; cmd: SellCommand; photo: Promise<string | null>; settle?: any; giveUp?: any };

/**
 * Hands-free selling on a live show. While it's on, the host can hold an item up and say
 * "item sell, vintage denim jacket, twenty dollars". The moment "item sell" is heard it grabs a photo from the live
 * camera; once a price is said and the host pauses, it grabs a second photo and lists the item: AI writes the title
 * and description, makes a clean studio photo for the shop, and the item is pinned on the show at the spoken price.
 */
export function useVoiceSell(opts: {
  enabled: boolean;
  streamId: string;
  camera: MutableRefObject<HostCamera | null>;
  aiOff: boolean;
  onStatus: (msg: string) => void;
  onListed: (msg: string) => void;
}) {
  const latest = useRef(opts);
  latest.current = opts;

  useEffect(() => {
    if (!opts.enabled || !liveVoiceAvailable) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    /** How many commands each recognition session has already handled. */
    const handled = new Map<number, number>();
    let pending: Pending | null = null;

    const clear = (p: Pending) => {
      clearTimeout(p.settle);
      clearTimeout(p.giveUp);
    };

    async function list(p: Pending) {
      clear(p);
      if (pending === p) pending = null;
      handled.set(p.session, Math.max(handled.get(p.session) ?? 0, p.count));
      const { streamId, camera, aiOff, onStatus, onListed } = latest.current;
      const price = p.cmd.priceCents!;
      onStatus(`Listing it for ${formatMoney(price)}…`);
      const photos = [await p.photo, await camera.current?.grab().catch(() => null)].filter((u): u is string => !!u);
      const fd = new FormData();
      fd.append("said", p.cmd.said);
      fd.append("priceCents", String(price));
      fd.append("quantity", "1");
      fd.append("ai", aiOff ? "false" : "true");
      fd.append("studio", aiOff ? "false" : "true");
      photos.forEach((uri, i) => fd.append("photos", { uri, name: `voice-${Date.now()}-${i}.jpg`, type: "image/jpeg" } as any));
      try {
        const r = await api(`/seller/streams/${streamId}/quick-list`, { form: fd, timeoutMs: 120_000 });
        onListed(`Listed "${r.product.title}" for ${formatMoney(price)} and pinned it.${r.aiNote ? ` ${r.aiNote}` : ""}`);
      } catch (e) {
        onStatus(`Couldn't list it: ${friendlyError(e)}`);
      }
    }

    function heard(text: string, session: number, isFinal: boolean) {
      const cmd = parseSellCommand(text);
      if (!cmd || cmd.count <= (handled.get(session) ?? 0)) return;
      let p = pending;
      if (!p || p.session !== session || p.count !== cmd.count) {
        if (p) clear(p);
        // Grab the photo right away: this is when the item is up to the camera.
        p = { session, count: cmd.count, cmd, photo: latest.current.camera.current?.grab().catch(() => null) ?? Promise.resolve(null) };
        pending = p;
        latest.current.onStatus('Heard "item sell". Say the price…');
        const mine = p;
        p.giveUp = setTimeout(() => {
          if (pending !== mine) return;
          pending = null;
          handled.set(mine.session, Math.max(handled.get(mine.session) ?? 0, mine.count));
          latest.current.onStatus('Didn\'t catch a price. Say "item sell" and the price again.');
        }, PRICE_WAIT_MS);
      }
      p.cmd = cmd;
      clearTimeout(p.settle);
      if (!cmd.priceCents) return;
      const ready = p;
      if (isFinal) list(ready);
      else ready.settle = setTimeout(() => list(ready), SETTLE_MS);
    }

    listenLive(heard, (message) => latest.current.onStatus(`Voice selling paused: ${message}`))
      .then((s) => (cancelled ? s() : (stop = s)))
      .catch((e) => latest.current.onStatus(friendlyError(e)));

    return () => {
      cancelled = true;
      if (pending) clear(pending);
      pending = null;
      stop?.();
    };
  }, [opts.enabled, opts.streamId]);
}
