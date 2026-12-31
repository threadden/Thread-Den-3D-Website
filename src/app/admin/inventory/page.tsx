import { eq } from "drizzle-orm";
import Link from "next/link";
import { StockRow } from "@/components/admin/stock-row";
import { H, Table } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
export const metadata = { title: "Inventory" };
export default async function P({ searchParams }: { searchParams: Promise<{ low?: string; q?: string }> }) {
  await requireAdmin(); const { low, q = "" } = await searchParams;
  const all = await (await getDb()).select({ id: s.variants.id, pid: s.products.id, name: s.products.name, color: s.productColors.name, hex: s.productColors.hex, pos: s.productColors.position, size: s.variants.size, sku: s.variants.sku, stock: s.variants.stock, low: s.variants.lowStockAt }).from(s.variants).innerJoin(s.products, eq(s.products.id, s.variants.productId)).innerJoin(s.productColors, eq(s.productColors.id, s.variants.colorId));
  const z = ["XS", "S", "M", "L", "XL", "XXL", "3XL"], n = all.filter((v) => v.stock <= v.low).length;
  const rows = all.filter((v) => (!low || v.stock <= v.low) && `${v.name} ${v.color} ${v.sku}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name) || a.pos - b.pos || z.indexOf(a.size) - z.indexOf(b.size));
  return <><H title="Inventory"><Link href="/admin/inventory" className={`btn min-h-11 ${low ? "btn-line" : ""}`}>All</Link><Link href="/admin/inventory?low=1" className={`btn min-h-11 ${low ? "" : "btn-line"}`}>Low or sold out ({n})</Link></H><form className="mb-6 max-w-sm">{low && <input type="hidden" name="low" value="1" />}<label className="sr-only" htmlFor="iq">Search stock</label><input id="iq" name="q" defaultValue={q} className="field" placeholder="Search name, colour or SKU" /></form><Table head={["Product", "Colour", "Size", "SKU", "In stock", "Warn at", ""]} empty={low ? "Nothing is running low." : "No stock matches that search."}>{rows.map((v) => <StockRow key={v.id + v.stock + v.low} v={v} />)}</Table></>;
}
