/** npm run razorpay:check   Asks Razorpay whether your keys work. Free, creates no order and moves no money. Never prints the secret. */
import { razorpayReady, testKeys } from "../src/lib/razorpay";
for (const f of [".env", ".env.local"]) try { process.loadEnvFile(f); } catch {}
const id = process.env.RAZORPAY_KEY_ID?.trim() ?? "", secret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
console.log(`${id ? "found  " : "MISSING"}  RAZORPAY_KEY_ID\n${secret ? "found  " : "MISSING"}  RAZORPAY_KEY_SECRET\n${process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ? "found  " : "not set"}  RAZORPAY_WEBHOOK_SECRET (only needed on the live site, Razorpay can't reach localhost)`);
if (!razorpayReady()) { console.log("\nOnline payment is OFF. Fill in both keys in .env.local."); process.exit(1); }
if (!/^rzp_(test|live)_/.test(id)) console.log("\nRAZORPAY_KEY_ID should start with rzp_test_ or rzp_live_. Are the two values swapped?");
testKeys().then(() => console.log(`\nRazorpay accepts the keys. Mode: ${id.startsWith("rzp_live_") ? "LIVE, customers pay REAL money" : "TEST, no real money moves"}.\nRestart the shop and online payment is on.`), (e: Error) => { console.log(`\n${/refused/.test(e.message) ? "Razorpay refused the keys. Generate a new pair in the dashboard and copy both values again." : e.message}`); process.exit(1); });
