/** Where the shop is, how far cash on delivery reaches, and how far an address is from it. The only place that reads these settings. */
export type Point = { lat: number; lng: number };
export type Place = { line1: string; line2?: string; city: string; state: string; pin: string };
/** near: inside the radius. far: outside it. unverified: the map couldn't place this address for certain. */
export type Reach = "near" | "far" | "unverified";

const num = (s?: string) => (s?.trim() ? Number(s) : NaN);
export function shopLocation(): { at: Point; radiusKm: number } | { problem: string } {
  const lat = num(process.env.SHOP_LATITUDE), lng = num(process.env.SHOP_LONGITUDE), radiusKm = process.env.COD_RADIUS_KM?.trim() ? num(process.env.COD_RADIUS_KM) : 5;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return { problem: "SHOP_LATITUDE and SHOP_LONGITUDE are not set." };
  if (lat < 6 || lat > 38 || lng < 68 || lng > 98) return { problem: "SHOP_LATITUDE and SHOP_LONGITUDE are not in India. Are they swapped?" };
  if (!(radiusKm > 0 && radiusKm <= 50)) return { problem: "COD_RADIUS_KM has to be a number of kilometres, like 5." };
  return { at: { lat, lng }, radiusKm };
}
export const mapKey = () => process.env.GOOGLE_MAPS_API_KEY?.trim() || null;
/** Cash on delivery stays off until the shop's own location and the map key are both there. */
export const codReady = () => !("problem" in shopLocation()) && !!mapKey();

/** Great-circle distance (Haversine), in whole metres. */
export function metres(a: Point, b: Point) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.round(2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h))));
}

type Box = { northeast: Point; southwest: Point };
export type GeoResult = { partial_match?: boolean; types: string[]; address_components: { types: string[]; long_name: string; short_name: string }[]; geometry: { location: Point; location_type: string; bounds?: Box; viewport: Box } };
/** An answer that only names one of these found the town or the PIN code, not the address. */
const TOO_WIDE = ["postal_code", "locality", "country", "administrative_area_level_1", "administrative_area_level_2", "administrative_area_level_3"];

export function judge(r: GeoResult | undefined, pin: string, shop: Point, radiusKm: number): { reach: Reach; m?: number } {
  const part = (t: string) => r?.address_components.find((c) => c.types.includes(t));
  if (!r || r.partial_match || part("country")?.short_name !== "IN" || part("postal_code")?.long_name.replace(/\s/g, "") !== pin) return { reach: "unverified" };
  const { location, location_type, bounds, viewport } = r.geometry, max = radiusKm * 1000, m = metres(shop, location);
  if (location_type === "ROOFTOP" || location_type === "RANGE_INTERPOLATED") return { reach: m <= max ? "near" : "far", m };
  // a street or a neighbourhood: every part of it has to be on the same side of the line
  const b = bounds ?? viewport, corners = [b.northeast, b.southwest, { lat: b.northeast.lat, lng: b.southwest.lng }, { lat: b.southwest.lat, lng: b.northeast.lng }];
  const closest = { lat: Math.min(Math.max(shop.lat, b.southwest.lat), b.northeast.lat), lng: Math.min(Math.max(shop.lng, b.southwest.lng), b.northeast.lng) };
  if (metres(shop, closest) > max) return { reach: "far", m };
  if (!r.types.some((t) => TOO_WIDE.includes(t)) && corners.every((c) => metres(shop, c) <= max)) return { reach: "near", m };
  return { reach: "unverified" };
}

/** Asks Google where an address is. Throws when it can't answer. The key goes in the address of the request, so that is never logged. */
export async function locate(p: Place): Promise<GeoResult | undefined> {
  const q = new URLSearchParams({ address: [p.line1, p.line2, p.city, `${p.state} ${p.pin}`, "India"].filter(Boolean).join(", "), components: "country:IN", region: "in", language: "en", key: mapKey()! });
  let j: { status: string; error_message?: string; results: GeoResult[] };
  try { j = await (await fetch(`${process.env.GEOCODE_API_BASE || "https://maps.googleapis.com/maps/api/geocode/json"}?${q}`, { signal: AbortSignal.timeout(6000), cache: "no-store" })).json(); } // the other base is for automated tests
  catch { throw new Error("Google Maps didn't answer."); }
  if (j.status === "ZERO_RESULTS") return undefined;
  if (j.status !== "OK") throw new Error(`Google Maps: ${j.status}${j.error_message ? `. ${j.error_message}` : ""}`);
  return j.results[0];
}
