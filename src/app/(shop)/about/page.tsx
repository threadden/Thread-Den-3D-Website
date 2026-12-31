import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Story } from "@/components/home/story";
import { Reveal, Stretch } from "@/components/ui/motion";
export const metadata: Metadata = { title: "About", description: "A needle, a thread and a den to work in. How Thread Den designs and makes its clothes.", alternates: { canonical: "/about" } };
export default function About() {
  return (
    <>
      <div className="wrap pt-28 md:pt-36"><h1 className="display pulled text-[14vw] md:text-[11vw]">A needle,<br />a thread,<br />a den</h1></div>
      <div className="wrap grid gap-10 py-16 md:grid-cols-12 md:py-28"><Reveal className="aspect-[16/10] md:col-span-8" side="left"><Image src="/media/campaign/store.webp" alt="T-shirts on a black rail in a sunlit room" fill sizes="(min-width:768px) 66vw, 100vw" quality={85} className="object-cover" /></Reveal><p className="self-end text-xl md:col-span-4">Thread Den makes oversized cotton with something drawn on it. We start with the shape, then the line, and stop as soon as it says enough.</p></div>
      <Story />
      <div className="wrap flex flex-col items-start gap-8 py-28 md:py-40"><Stretch className="text-[13vw] md:text-[8vw]">Wear your story</Stretch><Link href="/shop" className="btn">Shop now</Link></div>
    </>
  );
}
