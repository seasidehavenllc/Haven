import { describe, expect, it } from "vitest";
import { buyer, client, seller } from "./helpers";

describe("store directory", () => {
  it("lists approved stores with city, followers and live status, and says if you follow them", async () => {
    const s = await seller();
    const p = await s.call("POST", "/seller/products", { title: "Denim jacket", variants: [{ name: "M", priceCents: 3000, quantity: 1 }] });
    const st = await s.call("POST", "/seller/streams", { title: "Denim day", mode: "HUMAN", productIds: [p.json.id] });
    await s.call("POST", `/seller/streams/${st.json.id}/start`);
    await s.call("PUT", "/seller/shipping", { flatRateCents: 500, perAdditionalItemCents: 0, freeOverCents: null, handlingDays: 2, fromLine1: "9 Secret Rd", fromCity: "Valley View", fromRegion: "OH", fromCountry: "US" });
    const b = await buyer();
    await b.call("POST", `/users/${s.userId}/follow`);

    const list = await b.call("GET", "/stores?limit=60");
    expect(list.status).toBe(200);
    const row = list.json.stores.find((x: any) => x.sellerId && x.owner.id === s.userId);
    expect(row.name).toBe(`Shop ${s.tag}`);
    expect(row.followers).toBe(1);
    expect(row.followedByMe).toBe(true);
    expect(row.liveStreamId).toBe(st.json.id);
    expect(row.products).toBe(1);
    expect(row.location).toBe("Valley View, OH");
    // Live stores come first by default.
    expect(list.json.stores[0].liveStreamId).not.toBeNull();

    const anon = await (await client())("GET", `/stores?q=${encodeURIComponent(`Shop ${s.tag}`)}&sort=popular`);
    expect(anon.json.stores.map((x: any) => x.owner.id)).toEqual([s.userId]);
    expect(anon.json.stores[0].followedByMe).toBe(false);
    // Never the street address.
    expect(JSON.stringify(anon.json)).not.toContain("Secret");
  });
});
