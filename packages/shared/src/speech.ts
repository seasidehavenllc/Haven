/**
 * Turning what a seller says on a live show into a listing: the price, the leftover words as a title,
 * and the hands-free "item sell" voice command.
 */

const NUM = String.raw`(\d{1,6}(?:[.,]\d{1,2})?)`;

/** The price a seller said, in cents: "$45", "12.50 dollars", "price 30". null when there's no clear price. */
export function priceFromSpeech(text: string): number | null {
  const t = wordsToDigits(text);
  const m =
    t.match(new RegExp(String.raw`\$\s?${NUM}`)) ??
    t.match(new RegExp(String.raw`${NUM}\s*(?:dollars?|bucks?|usd)\b`, "i")) ??
    t.match(new RegExp(String.raw`\b(?:price|for|only|just)\s*(?:is\s*)?${NUM}\b`, "i"));
  if (!m) return null;
  const cents = Math.round(Number(m[1]!.replace(",", ".")) * 100);
  return cents > 0 ? cents : null;
}

/** What's left of the seller's words once the price is taken out, as a fallback title. */
export function titleFromSpeech(text: string): string {
  return wordsToDigits(text)
    .replace(/\$\s?\d[\d.,]*/g, "")
    .replace(/\b\d[\d.,]*\s*(?:dollars?|bucks?|usd)\b/gi, "")
    .replace(/\b(?:price|for|only|just)\s*(?:is\s*)?\d[\d.,]*\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.\-–]+|[\s,.\-–]+$/g, "")
    .trim()
    .slice(0, 160);
}

/**
 * The voice command that lists the item the seller is holding up: "item sell" (or "sell item" / "list item"),
 * then optionally what it is, then the price. Speech recognition often hears "item sell" as "items sell" or
 * "item cell", so those count too.
 */
export const SELL_TRIGGER = /\b(?:items?\s+(?:sell|cell|sale)|sell\s+(?:the\s+|this\s+)?item|list\s+(?:the\s+|this\s+)?item)\b[\s,.:;!-]*/gi;

export type SellCommand = {
  /** Where the trigger phrase ends in the transcript. */
  at: number;
  /** How many times the trigger has been said in this transcript (1 for the first command). Speech recognition
   * keeps rewriting earlier words, so this is a steadier way than `at` to tell a new command from the same one. */
  count: number;
  /** The words after the trigger, e.g. "vintage Levi's jacket size medium $20". */
  said: string;
  /** The spoken price, once there is one. A bare number at the end ("item sell 20") counts as dollars. */
  priceCents: number | null;
};

/** Finds the latest "item sell ..." command in a running transcript, or null when nobody said it. */
export function parseSellCommand(transcript: string): SellCommand | null {
  let last: RegExpExecArray | null = null;
  let count = 0;
  SELL_TRIGGER.lastIndex = 0;
  for (let m = SELL_TRIGGER.exec(transcript); m; m = SELL_TRIGGER.exec(transcript)) (last = m), count++;
  if (!last) return null;
  const at = last.index + last[0].length;
  const said = wordsToDigits(transcript.slice(at)).replace(/\s+/g, " ").trim().slice(0, 500);
  let priceCents = priceFromSpeech(said);
  if (!priceCents) {
    const bare = said.match(/(?:^|\s)(\d{1,5}(?:\.\d{1,2})?)\s*[.!]?$/);
    if (bare) priceCents = Math.round(Number(bare[1]) * 100) || null;
  }
  return { at, count, said, priceCents };
}

const ONES: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/**
 * Spoken prices sometimes come through as words ("twenty five dollars", "a hundred bucks"). Turns number
 * words that are followed by dollars/bucks into digits; anything else ("one jacket") is left alone.
 */
function wordsToDigits(text: string): string {
  const word = String.raw`(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|and)`;
  return text.replace(new RegExp(String.raw`\b((?:${word}[\s-]+)*${word})\s+(dollars?|bucks?)\b`, "gi"), (all, words: string, unit: string) => {
    let total = 0;
    let cur = 0;
    let any = false;
    for (const w of words.toLowerCase().split(/[\s-]+/)) {
      if (w === "and") continue;
      if (w === "a") cur = cur || 1;
      else if (ONES[w] != null) (cur += ONES[w]!), (any = true);
      else if (TENS[w] != null) (cur += TENS[w]!), (any = true);
      else if (w === "hundred") (cur = (cur || 1) * 100), (any = true);
      else if (w === "thousand") (total += (cur || 1) * 1000), (cur = 0), (any = true);
    }
    return any ? `${total + cur} ${unit}` : all;
  });
}
