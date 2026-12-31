"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Line = { variantId: string; productId: string; slug: string; name: string; color: string; size: string; price: number; image: string | null; qty: number };
type Panel = null | "bag" | "menu" | "search";
type Me = { name: string; email: string; phone: string | null; role: string } | null;
type S = {
  lines: Line[]; code: string; saved: string[]; me: Me; panel: Panel; synced: boolean;
  open: (p: Panel) => void; add: (l: Line) => void; setQty: (id: string, qty: number) => void; remove: (id: string) => void; clear: () => void; setCode: (c: string) => void;
  toggleSaved: (productId: string) => void; sync: () => Promise<void>;
};
const post = (body: unknown) => fetch("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Bag and guest wishlist live in this browser. Prices here are only for display: the server re-prices everything. */
export const useShop = create<S>()(
  persist(
    (set, get) => ({
      lines: [], code: "", saved: [], me: null, panel: null, synced: false,
      open: (panel) => set({ panel }),
      add: (l) => set((s) => {
        const at = s.lines.find((x) => x.variantId === l.variantId);
        return { panel: "bag", lines: at ? s.lines.map((x) => (x === at ? { ...x, ...l, qty: Math.min(10, x.qty + l.qty) } : x)) : [...s.lines, l] };
      }),
      setQty: (id, qty) => set((s) => ({ lines: s.lines.map((x) => (x.variantId === id ? { ...x, qty: Math.max(1, Math.min(10, qty)) } : x)) })),
      remove: (id) => set((s) => ({ lines: s.lines.filter((x) => x.variantId !== id) })),
      clear: () => set({ lines: [], code: "" }),
      setCode: (code) => set({ code }),
      toggleSaved: (id) => {
        const has = get().saved.includes(id);
        set((s) => ({ saved: has ? s.saved.filter((x) => x !== id) : [...s.saved, id] }));
        if (get().me) void post(has ? { remove: [id] } : { add: [id] });
      },
      /** On load and after signing in: join the guest wishlist with the account's. */
      sync: async () => {
        try {
          const r = await (await fetch("/api/wishlist")).json();
          const was = get().me;
          if (!r.user) { set({ me: null, synced: true, saved: was ? [] : get().saved }); return; }
          const mine = get().saved.filter((x) => !r.ids.includes(x));
          set({ me: r.user, synced: true });
          if (!was && mine.length) { const j = await (await post({ add: mine })).json(); set({ saved: j.ids ?? r.ids }); } else set({ saved: r.ids });
        } catch { set({ synced: true }); }
      },
    }),
    { name: "thread-den", version: 1, partialize: ({ lines, code, saved, me }) => ({ lines, code, saved, me }), skipHydration: true },
  ),
);
export const count = (l: Line[]) => l.reduce((n, x) => n + x.qty, 0);
export async function send<T = Record<string, never>>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => { throw new Error("We couldn\'t reach the shop. Check your connection and try again."); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
  return j as T;
}
