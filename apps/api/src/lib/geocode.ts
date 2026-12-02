/**
 * City-level geocoding for the store map, via OpenStreetMap's Nominatim
 * (https://operations.osmfoundation.org/policies/nominatim/): we only send a city, state and country,
 * identify ourselves, look each city up once (the result is saved), and space requests a second apart.
 */
let last = 0;

export async function geocodeCity(city: string, region: string, country = "US"): Promise<{ lat: number; lng: number } | null> {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const qs = new URLSearchParams({ city, state: region, country, format: "jsonv2", limit: "1" });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, {
      headers: { "User-Agent": "HavenMarketplace/1.0 (https://api.seasidehavenllc.com)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    if (!hit) return null;
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}
