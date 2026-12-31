/** npm run cod:check -- "street" "city" "state" "PIN"   Checks the shop's location settings and, with an address, how far it is. Uses one lookup. */
import { codReady, judge, locate, mapKey, shopLocation } from "../src/lib/distance";
for (const f of [".env", ".env.local"]) try { process.loadEnvFile(f); } catch {}
const s = shopLocation(), [line1, city, state, pin] = process.argv.slice(2);
if ("problem" in s) console.log(`Location: ${s.problem}`); else console.log(`Location: ${s.at.lat}, ${s.at.lng}. Check that this is your shop: https://www.google.com/maps?q=${s.at.lat},${s.at.lng}\nRadius: ${s.radiusKm} km`);
console.log(mapKey() ? "Google Maps key: found" : "Google Maps key: GOOGLE_MAPS_API_KEY is not set.");
if (!codReady() || "problem" in s) { console.log("Cash on delivery is OFF. Online payment isn't affected."); process.exit(1); }
if (!pin) { console.log('Settings are complete. To try an address: npm run cod:check -- "street" "city" "state" "PIN"'); process.exit(0); }
locate({ line1, city, state, pin }).then((r) => {
  const x = judge(r, pin, s.at, s.radiusKm);
  console.log(r ? `Google found it as ${r.geometry.location_type}${r.partial_match ? ", a partial match" : ""}, types: ${r.types.join(", ")}` : "Google found nothing for this address.");
  console.log({ near: `Cash on delivery: YES, ${((x.m ?? 0) / 1000).toFixed(2)} km away`, far: `Cash on delivery: NO, ${((x.m ?? 0) / 1000).toFixed(2)} km away`, unverified: "Cash on delivery: NO, the address couldn't be confirmed" }[x.reach]);
}, (e: Error) => { console.log(e.message); process.exit(1); });
