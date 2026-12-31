import "server-only";
import { limited } from "./auth";
import { sha256 } from "./crypto";
import { codReady, judge, locate, shopLocation, type GeoResult, type Place, type Reach } from "./distance";

export const COD_SAYS = {
  far: (km: number) => `Cash on Delivery is available only within ${km} km of our delivery location. Please select online payment to continue.`,
  unverified: "We couldn't confirm this address on the map, so Cash on Delivery isn't available for it. Check the address, or select online payment to continue.",
  off: "Cash on Delivery isn't available right now. Please select online payment to continue.",
};
/** The same address is asked about when it is typed and again when the order is placed. Google allows keeping a location for up to 30 days; an hour is plenty. */
const known = new Map<string, { r: GeoResult | undefined; until: number }>();
const DAILY = 1000; // lookups a day for the whole shop, so nobody can run up a bill. Google's free allowance in India is 70,000 a month.

/** Decides cash on delivery for one address. Everything uncertain is a no. */
export async function codReach(p: Place): Promise<{ reach: Reach | "off"; m?: number; says?: string }> {
  const shop = shopLocation();
  if ("problem" in shop || !codReady()) return { reach: "off", says: COD_SAYS.off };
  const key = sha256([p.line1, p.line2 ?? "", p.city, p.state, p.pin].map((x) => x.trim().toLowerCase().replace(/\s+/g, " ")).join("|"));
  let hit = known.get(key);
  if (!hit || hit.until < Date.now()) {
    try {
      if (await limited("geocode", DAILY, 86400)) throw new Error("the daily limit for address lookups is used up.");
      hit = { r: await locate(p), until: Date.now() + 36e5 };
      if (known.size > 500) known.clear();
      known.set(key, hit);
    } catch (e) { console.error("[cash on delivery]", (e as Error).message); return { reach: "unverified", says: COD_SAYS.unverified }; }
  }
  const x = judge(hit.r, p.pin, shop.at, shop.radiusKm);
  return { ...x, says: x.reach === "far" ? COD_SAYS.far(shop.radiusKm) : x.reach === "unverified" ? COD_SAYS.unverified : undefined };
}
