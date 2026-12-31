import { asc } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { lookAction } from "@/app/actions/admin";
import { H, Pill } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getProducts } from "@/lib/catalog";
import { getLookbook } from "@/lib/looks";
export const metadata = { title: "Lookbook" };
export default async function P() {
  await requireAdmin();
  const db = await getDb(), [looks, ps, shown] = await Promise.all([db.select().from(s.looks).orderBy(asc(s.looks.position), asc(s.looks.createdAt)), db.select({ id: s.products.id, name: s.products.name, status: s.products.status }).from(s.products), getProducts().then(getLookbook)]);
  const Act = ({ id, act, children, off, label }: { id: string; act: string; children: string; off?: boolean; label?: string }) => <form action={lookAction}><input type="hidden" name="id" value={id} /><button name="act" value={act} disabled={off} aria-label={label} className="link min-h-11 px-1 disabled:no-underline disabled:opacity-35">{children}</button></form>;
  return <><H title="Lookbook"><Link href="/lookbook" target="_blank" className="btn btn-line min-h-11">View lookbook</Link><Link href="/admin/lookbook/new" className="btn min-h-11">Add a look</Link></H>
    <p className="mb-8 max-w-[68ch]">A look is one photo. Tap the clothes in it to place a plus, and choose which product each plus opens. The first look is the large picture at the top of the page.</p>
    {!shown.own && <p className="mb-8 max-w-[68ch] border-l-2 border-ink pl-3">{shown.looks.length ? "Visitors still see the sample lookbook. It disappears when you publish your first look." : "Visitors see a short note that new pictures are coming, until you publish your first look."}</p>}
    {looks.length ? <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">{looks.map((l, i) => {
      const gone = l.spots.filter((x) => ps.find((p) => p.id === x.productId)?.status !== "active").length, names = [...new Set(l.spots.map((x) => ps.find((p) => p.id === x.productId)?.name).filter(Boolean))];
      return <li key={l.id} className="flex flex-col"><Link href={`/admin/lookbook/${l.id}`} className="relative block h-72 bg-wall"><Image src={l.src} alt={l.alt} fill sizes="(min-width:1280px) 26vw, 50vw" className="object-contain" /></Link>
        <div className="mt-3 flex items-start justify-between gap-3"><h2 className="font-semibold"><Link href={`/admin/lookbook/${l.id}`} className="link">{l.title || "Untitled look"}</Link></h2><Pill strong={l.live}>{l.live ? "Published" : "Draft"}</Pill></div>
        <p className="mt-1 text-sm text-smoke">{l.chapter && `${l.chapter}. `}{names.length ? names.join(", ") : "No products yet"}</p>
        {gone > 0 && <p className="mt-1 text-sm text-alert">{gone === 1 ? "One plus isn't shown: its product is" : `${gone} plus symbols aren't shown: their products are`} hidden or deleted.</p>}
        <div className="mt-1 flex flex-wrap gap-x-4 text-sm"><Act id={l.id} act="up" off={i === 0} label={`Move ${l.title || "look"} earlier`}>Earlier</Act><Act id={l.id} act="down" off={i === looks.length - 1} label={`Move ${l.title || "look"} later`}>Later</Act>{l.live ? <Act id={l.id} act="hide">Hide</Act> : <Act id={l.id} act="show" off={!l.title}>Publish</Act>}</div></li>;
    })}</ul> : <p className="border-t border-line py-10 text-smoke">You have no looks yet. Add one with a photo of your own clothes.</p>}</>;
}
