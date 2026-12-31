import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUp } from "@/components/account/auth-forms";
import { Page } from "@/components/shell/page";
import { getUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Create an account", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ next?: string; token?: string }> }) {
  const s = await searchParams;
  if (await getUser()) redirect("/account");
  return <Page title="Create an account" lead="Check out faster and keep your wishlist on every device."><div className="max-w-md"><SignUp next={s.next} /></div></Page>;
}
