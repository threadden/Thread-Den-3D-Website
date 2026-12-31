import Link from "next/link";
import { ContactInfo } from "./contact-info";
/** Closes every support page: a person to talk to. */
export function Help() {
  return <section aria-labelledby="help" className="rule mt-16 grid gap-8 pt-8 sm:grid-cols-2"><div><h2 id="help" className="title text-3xl">Still need a hand?</h2><p className="mt-3 max-w-[36ch]">Tell us your order number if it is about an order.</p><Link href="/contact" className="btn mt-6">Contact us</Link></div><ContactInfo /></section>;
}
