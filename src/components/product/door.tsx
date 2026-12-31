import Image from "next/image";
import Link from "next/link";
import { COLLECTIONS } from "@/lib/config";
import { Reveal, Stretch } from "../ui/motion";

/** Picture and name that open a collection. */
export function Door({ c, n, img, cell, shape, side = "bottom" }: { c: string; n: number; img: string; cell: string; shape: string; side?: "bottom" | "left" | "right" }) {
  const col = COLLECTIONS.find((x) => x.id === c)!;
  return (
    <Link href={`/shop?collection=${c}`} className={`group block ${cell}`}>
      <Reveal side={side} className={shape}><Image src={img} alt="" fill sizes="(min-width:768px) 58vw, 100vw" quality={85} className="object-cover transition-transform duration-[1.4s] ease-cloth group-hover:scale-[1.035]" /></Reveal>
      <Stretch className="mt-4 text-[9.6vw] md:text-[min(4vw,4.2rem)]">{col.name}</Stretch>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4"><span>{col.line}</span><span className="link shrink-0">See {n} {n === 1 ? "piece" : "pieces"}</span></p>
    </Link>
  );
}
