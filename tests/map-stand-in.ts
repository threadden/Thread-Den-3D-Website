/** Answers like Google's Geocoding API. "4.2 km Street" is found 4.2 km north of the shop; the other names below show what can go wrong. */
import { createServer, type Server } from "node:http";
export const SHOP = { lat: 12.9, lng: 80.1 }, KEY = "map_test_key";
export const mapEnv = (port: number) => ({ SHOP_LATITUDE: String(SHOP.lat), SHOP_LONGITUDE: String(SHOP.lng), COD_RADIUS_KM: "", GOOGLE_MAPS_API_KEY: KEY, GEOCODE_API_BASE: `http://localhost:${port}/geocode` });
export const north = (km: number) => ({ lat: SHOP.lat + (km / 6371.0088) * (180 / Math.PI), lng: SHOP.lng });
const box = (from: number, to: number) => ({ southwest: { lat: north(from).lat, lng: SHOP.lng - 0.005 }, northeast: { lat: north(to).lat, lng: SHOP.lng + 0.005 } });
export const state = { calls: 0, down: false };
export function answer(url: string) {
  const q = new URL(url, "http://x").searchParams, a = q.get("address") ?? "", pin = a.match(/\b[1-9]\d{5}\b/)?.[0] ?? "";
  state.calls++;
  if (state.down) return { status: "UNKNOWN_ERROR", results: [] };
  if (q.get("key") !== KEY) return { status: "REQUEST_DENIED", error_message: "The provided API key is invalid.", results: [] };
  const r = (km: number, type = "ROOFTOP", more = {}, types = ["street_address"], post = pin) => ({ status: "OK", results: [{ types, address_components: [{ types: ["country"], long_name: "India", short_name: "IN" }, { types: ["postal_code"], long_name: post, short_name: post }], geometry: { location: north(km), location_type: type, viewport: box(km - 0.1, km + 0.1) }, ...more }] });
  const area = (from: number, to: number, types: string[]) => { const x = r((from + to) / 2, "APPROXIMATE", {}, types); (x.results[0].geometry as Record<string, unknown>).bounds = box(from, to); return x; };
  if (/nowhere/i.test(a)) return { status: "ZERO_RESULTS", results: [] };
  if (/misspelt/i.test(a)) return r(1, "ROOFTOP", { partial_match: true });
  if (/other pin/i.test(a)) return r(1, "ROOFTOP", {}, undefined, "600001");
  if (/only the pin/i.test(a)) return area(-1, 1, ["postal_code"]);
  if (/across the line/i.test(a)) return area(4, 6, ["neighborhood"]);
  if (/small neighbourhood/i.test(a)) return area(1, 2, ["neighborhood"]);
  return r(Number(a.match(/([\d.]+) km/)?.[1] ?? 1));
}
export const mapServer = (port: number): Server => createServer((q, r) => { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify(answer(q.url!))); }).listen(port);
