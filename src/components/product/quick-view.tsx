"use client";
import { productHref } from "@/lib/config";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/catalog";
import { CloseButton, Sheet } from "../ui/sheet";
import { BuyBox } from "./buy-box";
export function QuickView({ p, onClose }: { p: Product | null; onClose: () => void }) { return <Sheet open={!!p} onClose={onClose} label={p ? `Quick view: ${p.name}` : "Quick view"}>{p && <Body key={p.id} p={p} close={onClose} />}</Sheet>; }
function Body({ p, close }: { p: Product; close: () => void }) {
  const [c, set] = useState(0), k = p.colors[c];
  return <div className="wrap pb-10 pt-3"><div className="flex items-start justify-between gap-4"><h2 className="title pt-2 text-3xl">{p.name}</h2><CloseButton onClick={close} /></div><div className="grid grid-cols-2 bg-wall">{[k.imageFront, k.imageBack].map((s, i) => s && <Image key={i} src={s} alt={`${p.name}${k.name ? ` in ${k.name}` : ""}, picture ${i + 1}`} width={360} height={480} className="aspect-[3/4] w-full object-contain" />)}</div><p className="my-4">{p.description}</p><BuyBox p={p} color={c} setColor={set} /><Link href={productHref(p.slug, k.name)} onClick={close} className="link mt-5 inline-block py-1 font-medium">{k.view === "photos" ? "See every photo" : "Turn it around in 3D"}</Link></div>;
}
