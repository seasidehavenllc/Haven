import { randomUUID } from "node:crypto";
import { runAi } from "../ai/gateway";
import { imageAdapters, STUDIO_PHOTO_PROMPT } from "../ai/image";
import { storeUpload } from "../storage";

/**
 * Makes a clean studio-style product photo from a live-show frame: the seller's hands and room are removed and
 * the item sits on a plain studio backdrop. Metered as PRODUCT_PHOTO. Never throws: on any failure the caller
 * keeps the original photo and shows `note` to the seller.
 */
export async function studioPhoto(opts: { sellerId: string; userId: string; streamId?: string; photo: { mime: string; bytes: Buffer } }): Promise<{ url: string; note: "" } | { url: null; note: string }> {
  try {
    const r = await runAi(
      { sellerId: opts.sellerId, userId: opts.userId, feature: "PRODUCT_PHOTO", streamId: opts.streamId, idempotencyKey: `photo:${randomUUID()}` },
      imageAdapters,
      (a, key, model) => a.edit(key, { model, image: { mime: opts.photo.mime, bytes: opts.photo.bytes }, prompt: STUDIO_PHOTO_PROMPT }),
    );
    const stored = await storeUpload(r.output.bytes, `studio/${opts.sellerId}`);
    if (!stored.mime.startsWith("image/")) throw new Error("not an image");
    return { url: stored.url, note: "" };
  } catch (e: any) {
    const why =
      e?.status === 402 ? "you're out of AI credits or your plan doesn't include it" : e?.code === "not_configured" ? "no image AI is set up yet" : "the image AI couldn't do it this time";
    return { url: null, note: `Used your live photo because a studio photo wasn't possible (${why}).` };
  }
}
