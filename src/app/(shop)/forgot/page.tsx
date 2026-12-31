import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Forgot } from "@/components/account/auth-forms";
import { Page } from "@/components/shell/page";
import { getUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Reset your password", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ next?: string; token?: string }> }) {
  const s = await searchParams;
  void s; if (await getUser()) redirect("/account");
  return <Page title="Reset your password" lead="Enter your email and we'll send a link."><div className="max-w-md"><Forgot  /></div></Page>;
}
