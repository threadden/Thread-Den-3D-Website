"use client";
import { Heart, Menu, Search, ShoppingBag, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/brand/logo";
import { count, useShop } from "@/lib/store";

export function Header() {
  const { lines, saved, me, open } = useShop();
  const [solid, setSolid] = useState(false), [hidden, setHidden] = useState(false);
  const path = usePathname();
  useEffect(() => {
    let last = scrollY;
    const f = () => { setSolid(scrollY > (path === "/" ? innerHeight * 5 : 40)); // over the 3D stage the bar stays clear
      if (Math.abs(scrollY - last) > 6) { setHidden(scrollY > last && scrollY > innerHeight * 0.12); last = scrollY; } };
    f(); addEventListener("scroll", f, { passive: true });
    return () => removeEventListener("scroll", f);
  }, [path]);
  const n = count(lines), overDark = path === "/lookbook" && !solid;
  const nav = [["Shop", "/shop"], ["Lookbook", "/lookbook"], ["About", "/about"]];
  const icon = "relative grid size-11 place-items-center";
  return (
    <header className={`fixed inset-x-0 top-0 z-40 transition-[transform,background-color,color] duration-500 ease-cloth focus-within:translate-y-0 ${hidden ? "-translate-y-full" : ""} ${solid ? "bg-wall/92 backdrop-blur-sm" : ""} ${overDark ? "text-chalk" : ""}`}>
      <div className="wrap grid h-16 grid-cols-[1fr_auto_1fr] items-center md:h-20">
        <nav aria-label="Main" className="hidden gap-7 md:flex">
          {nav.map(([t, h]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined} className="py-2 font-medium underline-offset-[0.4em] hover:underline aria-[current]:underline">{t}</Link>)}
        </nav>
        <button type="button" className={`${icon} -ml-2.5 md:hidden`} aria-label="Open menu" onClick={() => open("menu")}><Menu strokeWidth={1.5} /></button>
        <Link href="/" aria-label="Thread Den, home" className="block p-2"><Wordmark className="h-[0.95rem] w-auto md:h-[1.15rem]" /></Link>
        <div className="-mr-2.5 flex justify-end">
          <button type="button" className={icon} aria-label="Search" onClick={() => open("search")}><Search size={21} strokeWidth={1.5} /></button>
          <Link href={me ? "/account" : "/login"} className={`${icon} hidden md:grid`} aria-label={me ? "Your account" : "Sign in"}><User size={21} strokeWidth={1.5} /></Link>
          <Link href="/wishlist" className={`${icon} hidden md:grid`} aria-label={`Wishlist, ${saved.length} saved`}><Heart size={21} strokeWidth={1.5} fill={saved.length ? "currentColor" : "none"} /></Link>
          <button type="button" className={icon} aria-label={`Bag, ${n} ${n === 1 ? "item" : "items"}`} onClick={() => open("bag")}>
            <ShoppingBag size={21} strokeWidth={1.5} />
            {n > 0 && <span key={n} className={`absolute right-0.5 top-0.5 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full px-1 text-[0.7rem] font-semibold leading-none ${overDark ? "bg-chalk text-ink" : "bg-ink text-chalk"}`}>{n}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}
