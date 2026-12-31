import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/account";
import { AdminNav } from "@/components/admin/nav";
import { Wordmark } from "@/components/brand/logo";
import { requireAdmin } from "@/lib/auth";
import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
export const metadata: Metadata = { title: { default: "Admin", template: "%s | Thread Den admin" }, robots: { index: false, follow: false } };
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await requireAdmin();
  const [pend] = await (await getDb()).select({ n: count() }).from(schema.reviews).where(eq(schema.reviews.status, "pending"));
  return (
    <div className="min-h-svh bg-paper lg:grid lg:grid-cols-[14rem_1fr]">
      <aside className="on-dark flex flex-col bg-black p-4 text-chalk lg:sticky lg:top-0 lg:h-svh lg:p-6"><div className="flex items-center justify-between"><Link href="/admin" aria-label="Admin home"><Wordmark className="h-4 w-auto" /></Link><div className="flex gap-5 text-sm lg:hidden"><Link href="/" className="link py-2">View shop</Link><form action={signOut}><button className="link py-2">Sign out</button></form></div></div><AdminNav pendingReviews={Number(pend?.n ?? 0)} /><div className="mt-auto hidden space-y-2 text-sm lg:block"><p className="truncate text-chalk/70">{u.email}</p><Link href="/" className="link block">View shop</Link><form action={signOut}><button className="link">Sign out</button></form></div></aside>
      <main className="min-w-0 p-4 pb-24 md:p-8 lg:p-10">{children}</main>
    </div>
  );
}
