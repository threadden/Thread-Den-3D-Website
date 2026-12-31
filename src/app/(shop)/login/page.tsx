import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "@/components/account/auth-forms";
import { Page } from "@/components/shell/page";
import { getUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Sign in", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ next?: string; token?: string }> }) {
  const s = await searchParams;
  if (await getUser()) redirect("/account");
  return <Page title="Sign in" lead="Your orders, addresses and wishlist."><div className="max-w-md"><SignIn next={s.next} /></div></Page>;
}
