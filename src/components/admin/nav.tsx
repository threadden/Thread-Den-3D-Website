"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const L = [["Overview", "/admin"], ["Orders", "/admin/orders"], ["Invoices", "/admin/invoices"], ["Requests", "/admin/requests"], ["Products", "/admin/products"], ["Categories", "/admin/categories"], ["Lookbook", "/admin/lookbook"], ["Inventory", "/admin/inventory"], ["Coupons", "/admin/coupons"], ["Customers", "/admin/customers"], ["Customer Reviews", "/admin/reviews"], ["Messages", "/admin/messages"], ["Emails", "/admin/emails"]];
export function AdminNav({ pendingReviews = 0 }: { pendingReviews?: number }) {
  const p = usePathname();
  return (
    <nav aria-label="Admin" className="no-bar mt-3 flex gap-1 overflow-x-auto lg:mt-10 lg:flex-col">
      {L.map(([t, h]) => {
        const current = h === "/admin" ? p === h : p.startsWith(h);
        const showBadge = h === "/admin/reviews" && pendingReviews > 0;
        return (
          <Link
            key={h}
            href={h}
            aria-current={current ? "page" : undefined}
            className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 font-medium text-chalk/75 hover:text-chalk aria-[current]:bg-chalk aria-[current]:text-ink"
          >
            <span>{t}</span>
            {showBadge && (
              <span className={`min-w-5 px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums ${current ? "bg-ink text-chalk" : "bg-[#c5a059] text-black"}`}>
                {pendingReviews}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
