import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Reset } from "@/components/account/auth-forms";
import { Page } from "@/components/shell/page";
import { getUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ next?: string; token?: string }> }) {
  const s = await searchParams;
  if (!s.token) redirect("/forgot"); void getUser;
  return <Page title="Choose a new password" lead="This signs you out everywhere else."><div className="max-w-md"><Reset token={s.token} /></div></Page>;
}
