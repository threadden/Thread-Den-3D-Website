"use client";
import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/catalog";
import { useShop } from "@/lib/store";
import { Page } from "../shell/page";
import { EmptyHanger } from "../shell/panels";
import { QuickView } from "./quick-view";
import { Tile } from "./tile";
export function WishlistView({ all }: { all: Product[] }) {
  const { saved, me, synced } = useShop(), [q, setQ] = useState<Product | null>(null);
  const list = all.filter((p) => saved.includes(p.id));
  return (
    <Page wide title="Wishlist" lead={synced && !me && list.length > 0 ? <>Saved on this device. <Link href="/login?next=/wishlist" className="link">Sign in</Link> to keep it everywhere.</> : undefined}>
      {!synced ? <p role="status">Opening your wishlist</p> : list.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-3 md:gap-x-6 lg:grid-cols-4">{list.map((p) => <Tile key={p.id} p={p} onQuick={() => setQ(p)} />)}</div> : <div className="space-y-6 py-10"><EmptyHanger /><p className="text-xl">Nothing saved yet. Tap the heart on anything you want to come back to.</p><Link href="/shop" className="btn">Shop everything</Link></div>}
      <QuickView p={q} onClose={() => setQ(null)} />
    </Page>
  );
}
