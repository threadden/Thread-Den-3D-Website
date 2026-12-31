import Link from "next/link";
/** Inside the shop, where the header already carries the name. */
export default function NotFound() { return <section className="wrap flex min-h-svh flex-col justify-center pb-16 pt-32"><h1 className="display text-[15vw] md:text-[11vw]">Loose<br />thread</h1><p className="mt-6 max-w-[40ch] text-lg">This page doesn&apos;t exist, or it has moved. The rail is still where you left it.</p><div className="mt-6 flex gap-3"><Link href="/shop" className="btn">Shop everything</Link><Link href="/" className="btn btn-line">Go home</Link></div></section>; }
