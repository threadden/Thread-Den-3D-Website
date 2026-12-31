import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LookForm } from "@/components/admin/look-form";
import { H, Pill } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
export const metadata = { title: "Edit look" };
export default async function P({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  const { id } = await params, { saved } = await searchParams, db = await getDb(), fresh = id === "new";
  if (!fresh && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [[look], ps, cs, all] = await Promise.all([fresh ? Promise.resolve([undefined]) : db.select().from(s.looks).where(eq(s.looks.id, id)), db.select({ id: s.products.id, name: s.products.name, status: s.products.status }).from(s.products).orderBy(desc(s.products.createdAt)), db.select({ id: s.productColors.id, productId: s.productColors.productId, name: s.productColors.name, image: s.productColors.imageFront }).from(s.productColors).orderBy(asc(s.productColors.position)), db.select({ chapter: s.looks.chapter }).from(s.looks)]);
  if (!fresh && !look) notFound();
  return <><H title={fresh ? "New look" : look!.title || "Untitled look"}>{look && <Pill strong={look.live}>{look.live ? "Published" : "Draft"}</Pill>}</H>
    <p className="-mt-4 mb-6"><Link href="/admin/lookbook" className="link">All looks</Link></p>
    {saved && <p role="status" className="mb-6 max-w-[60ch] border-l-2 border-ink pl-3 font-medium">{saved === "live" ? <>Published. <Link href="/lookbook" target="_blank" className="link">See it in the lookbook</Link></> : "Saved as a draft. Visitors don't see it."}</p>}
    <LookForm key={look?.id ?? "new"} look={look ? { id: look.id, src: look.src, w: look.w, h: look.h, title: look.title, line: look.line, chapter: look.chapter, alt: look.alt, live: look.live, spots: look.spots } : null} products={ps.map((p) => ({ id: p.id, name: p.name, live: p.status === "active", colors: cs.filter((c) => c.productId === p.id).map(({ id, name, image }) => ({ id, name, image })) }))} chapters={[...new Set(all.map((x) => x.chapter).filter(Boolean))]} /></>;
}
