import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { hideReview } from "@/app/actions/admin";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
export const metadata = { title: "Reviews" };
export default async function P() {
  await requireAdmin();
  const rows = await (await getDb()).select({ r: s.reviews, product: s.products.name, slug: s.products.slug, by: s.users.name, email: s.users.email }).from(s.reviews).innerJoin(s.products, eq(s.products.id, s.reviews.productId)).innerJoin(s.users, eq(s.users.id, s.reviews.userId)).orderBy(desc(s.reviews.createdAt)).limit(300);
  return <><H title="Reviews" /><p className="mb-6 max-w-[60ch]">Reviews appear in the shop straight away. Hide the ones that are abusive, private or not about the product. A low rating on its own is worth keeping: shoppers trust a mix.</p><Table head={["Product", "Rating", "Review", "By", "Date", "Shown", ""]} empty="No reviews yet.">{rows.map(({ r, product, slug, by, email }) => <tr key={r.id} className={r.hidden ? "text-smoke" : ""}><td><Link href={`/product/${slug}#reviews`} className="link font-semibold">{product}</Link></td><td className="whitespace-nowrap tabular-nums">{r.rating} of 5</td><td className="max-w-md whitespace-pre-line">{r.title && <b className="block font-semibold">{r.title}</b>}{r.body}</td><td>{by}<span className="block text-sm text-smoke">{email}{r.verified && ", bought it"}</span></td><td className="whitespace-nowrap">{day(r.createdAt)}</td><td><Pill strong={!r.hidden}>{r.hidden ? "Hidden" : "Live"}</Pill></td><td><form action={hideReview}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="on" value={r.hidden ? "0" : "1"} /><button className="link py-1">{r.hidden ? "Show" : "Hide"}</button></form></td></tr>)}</Table></>;
}
