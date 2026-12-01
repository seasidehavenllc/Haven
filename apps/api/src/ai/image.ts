import { ProviderError, type AdapterResult } from "./adapters";

/**
 * Image editing adapters for studio product photos. Like the voice adapters they are picked by
 * Admin → AI providers routing (capability IMAGE_EDIT), get their key from the provider row's env var,
 * and are priced per image through AiProviderModel.unitCostMicros.
 */
export interface ImageEditAdapter {
  id: string;
  edit(apiKey: string, req: { model: string; image: { mime: string; bytes: Buffer }; prompt: string }): Promise<AdapterResult<{ mime: string; bytes: Buffer }>>;
}

/** What every studio photo asks for. The item itself must not change: buyers are paying for the real one. */
export const STUDIO_PHOTO_PROMPT = [
  "Turn this photo into a clean, professional e-commerce product photo of the main item being shown.",
  "Remove the person, hands, fingers and everything in the background. Place the item alone, centered and upright, on a seamless light-gray-to-white studio backdrop with soft, even lighting and a subtle natural shadow beneath it.",
  "Keep the item exactly as it is: the same shape, colors, materials, printing, logos, labels, size proportions, and any wear, scratches or flaws. Do not add, remove, fix, or invent details, text, accessories or packaging.",
  "If part of the item was hidden by a hand, fill in only what is clearly implied by the visible parts. Square framing, the item filling most of the frame. No text, watermark or border.",
].join(" ");

const unit = <T>(output: T): AdapterResult<T> => ({ output, inputTokens: 0, outputTokens: 0 });

async function post(provider: string, url: string, init: RequestInit) {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
  } catch {
    throw new ProviderError(provider, "connection error", true);
  }
  if (!res.ok) throw new ProviderError(provider, `${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`, res.status === 429 || res.status >= 500);
  return res.json() as Promise<any>;
}

/** Google Gemini image models (generateContent returning an inline image), e.g. gemini-2.5-flash-image. */
export const geminiImage: ImageEditAdapter = {
  id: "gemini",
  async edit(key, { model, image, prompt }) {
    const json = await post("gemini", `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: image.mime, data: image.bytes.toString("base64") } }, { text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } },
      }),
    });
    if (json.promptFeedback?.blockReason) throw new ProviderError("gemini", "request declined by model safety system", false);
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((p: any) => p.inline_data?.data || p.inlineData?.data);
    const data = img?.inline_data ?? img?.inlineData;
    if (!data) throw new ProviderError("gemini", "no image in response", true);
    return unit({ mime: data.mime_type ?? data.mimeType ?? "image/png", bytes: Buffer.from(data.data, "base64") });
  },
};

/** OpenAI image edits (https://platform.openai.com/docs/api-reference/images/createEdit), e.g. gpt-image-1. */
export const openaiImage: ImageEditAdapter = {
  id: "openai",
  async edit(key, { model, image, prompt }) {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    form.append("quality", "medium");
    form.append("image[]", new Blob([new Uint8Array(image.bytes)], { type: image.mime }), image.mime === "image/png" ? "item.png" : "item.jpg");
    const json = await post("openai", "https://api.openai.com/v1/images/edits", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form });
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new ProviderError("openai", "no image in response", true);
    return unit({ mime: "image/png", bytes: Buffer.from(b64, "base64") });
  },
};

export const imageAdapters: Record<string, ImageEditAdapter> = { gemini: geminiImage, openai: openaiImage };
