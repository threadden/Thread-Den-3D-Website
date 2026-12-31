"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const L = [["Overview", "/admin"], ["Orders", "/admin/orders"], ["Invoices", "/admin/invoices"], ["Requests", "/admin/requests"], ["Products", "/admin/products"], ["Lookbook", "/admin/lookbook"], ["Inventory", "/admin/inventory"], ["Coupons", "/admin/coupons"], ["Customers", "/admin/customers"], ["Reviews", "/admin/reviews"], ["Messages", "/admin/messages"], ["Emails", "/admin/emails"]];
export function AdminNav() { const p = usePathname(); return <nav aria-label="Admin" className="no-bar mt-3 flex gap-1 overflow-x-auto lg:mt-10 lg:flex-col">{L.map(([t, h]) => <Link key={h} href={h} aria-current={(h === "/admin" ? p === h : p.startsWith(h)) ? "page" : undefined} className="shrink-0 px-3 py-2 font-medium text-chalk/75 hover:text-chalk aria-[current]:bg-chalk aria-[current]:text-ink">{t}</Link>)}</nav>; }
