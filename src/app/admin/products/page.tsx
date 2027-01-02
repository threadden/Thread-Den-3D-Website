import { asc, desc } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { toggleFeatured } from "@/app/actions/admin";
import { DeleteProductButton } from "@/components/admin/product-delete";
import { H, Pill, Table } from "@/components/admin/ui";
import { Note } from "@/components/ui/form";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isBuiltIn, rupees } from "@/lib/config";

export const metadata = { title: "Products" };

export default async function P({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  await requireAdmin();
  const [{ deleted }, db] = await Promise.all([searchParams, getDb()]);
  const [ps, cs, vs, js, cats] = await Promise.all([
    db.select().from(s.products).orderBy(desc(s.products.createdAt)),
    db.select().from(s.productColors).orderBy(asc(s.productColors.position)),
    db.select().from(s.variants),
    db.select({ id: s.modelJobs.id, productId: s.modelJobs.productId, status: s.modelJobs.status, approval: s.modelJobs.approval, at: s.modelJobs.createdAt, colorId: s.modelJobs.colorId }).from(s.modelJobs).orderBy(desc(s.modelJobs.createdAt)),
    db.select({ slug: s.categories.slug, name: s.categories.name }).from(s.categories),
  ]);
  const catName = (slug: string) => cats.find((x) => x.slug.toLowerCase() === slug.toLowerCase())?.name ?? (slug || "Not chosen");
  const three = (id: string, kind: string) => {
    const c = cs.filter((x) => x.productId === id), j = c.map((x) => js.find((y) => y.colorId === x.id)), n = c.filter((x) => x.modelUrl && !x.photosOnly).length;
    if (j.some((x) => x && ["waiting", "processing", "saving"].includes(x.status))) return "Being made";
    if (j.some((x) => x?.status === "ready" && x.approval === "pending")) return <Pill strong>Needs approval</Pill>;
    if (j.some((x) => x?.status === "failed")) return <Pill bad>Failed</Pill>;
    return n ? (c.length > 1 ? `${n} of ${c.length} colours` : "Approved") : isBuiltIn(kind) ? "Built in" : kind === "custom" ? "Uploaded" : "Photos";
  };
  return (
    <>
      <H title={`Products (${ps.length})`}>
        <Link href="/admin/categories" className="btn btn-line min-h-11">Manage categories</Link>
        <Link href="/admin/products/new" className="btn min-h-11">Add product</Link>
      </H>
      {deleted && (
        <div className="mb-6">
          <Note state={{ ok: `"${deleted}" was deleted. Historical orders, payments, and reviews were preserved.` }} />
        </div>
      )}
      <Table head={["", "Name", "Category", "Price", "Stock", "3D", "Status", "Featured", "Actions"]} empty="No products yet.">
        {ps.map((p) => {
          const c = cs.find((x) => x.productId === p.id), n = vs.filter((v) => v.productId === p.id).reduce((a, v) => a + v.stock, 0);
          return (
            <tr key={p.id}>
              <td className="w-16">{c?.imageFront && <Image src={c.imageFront} alt="" width={48} height={64} className="aspect-[3/4] object-cover" />}</td>
              <td><Link href={`/admin/products/${p.id}`} className="link font-semibold">{p.name}</Link></td>
              <td>{catName(p.category)}</td>
              <td className="tabular-nums">{p.price ? rupees(p.price) : "Not set"}{p.compareAt && <s className="ml-2 text-smoke">{rupees(p.compareAt)}</s>}</td>
              <td className="tabular-nums">{n || <Pill bad>Sold out</Pill>}</td>
              <td className="whitespace-nowrap">{three(p.id, p.kind)}</td>
              <td><Pill strong={p.status === "active"}>{p.status === "active" ? "Live" : "Draft"}</Pill></td>
              <td>
                <form action={toggleFeatured}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="on" value={p.featured ? "0" : "1"} />
                  <button className="link py-1">{p.featured ? "Yes, on the rail" : "No"}</button>
                </form>
              </td>
              <td className="whitespace-nowrap">
                <div className="flex items-center gap-4">
                  {p.status === "active" && <Link href={`/product/${p.slug}`} className="link text-sm">View</Link>}
                  <DeleteProductButton id={p.id} name={p.name} />
                </div>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
