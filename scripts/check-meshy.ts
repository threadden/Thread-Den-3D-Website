/** npm run meshy:check   Asks Meshy for the credit balance. It uses no credits, sends no photos and never prints the key. */
import { existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
const key = process.env.MESHY_API_KEY?.trim(), base = (process.env.MESHY_API_BASE || "https://api.meshy.ai").replace(/\/$/, "");
const stop = (m: string) => { console.error(m); process.exitCode = 1; };
async function main() {
  if (!key) return stop("MESHY_API_KEY is empty. Put your key in .env.local, in the same folder as package.json, and save the file.");
  let r: Response;
  try { r = await fetch(`${base}/openapi/v2/balance`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) }); }
  catch { return stop("Meshy can't be reached. Check your internet connection, then try again."); }
  if (r.status === 401) return stop("Meshy didn't accept this key. Copy it again from Meshy's API settings, without spaces or quotes, or create a new one.");
  if (r.status === 402 || r.status === 403) return stop("Meshy knows this key but doesn't allow API access. Check that the plan is Pro or higher and that the key has no restrictions.");
  if (!r.ok) return stop(`Meshy answered with error ${r.status}. Try again in a few minutes.`);
  const { balance = 0 } = (await r.json()) as { balance?: number };
  console.log(`Meshy accepted the key. Balance: ${balance} credits, enough for about ${Math.floor(balance / 30)} models at 30 credits each.`);
  if (balance < 30) stop("That isn't enough for one model. Add credits on meshy.ai.");
  console.log("Now restart the shop, so it picks up the key.");
}
void main();
