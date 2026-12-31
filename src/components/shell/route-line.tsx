"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** A thread drawn along the top edge while the next page is on its way. Quick changes never show it, and it can't get stuck. */
export function RouteLine() {
  const path = usePathname(), query = useSearchParams().toString(), [on, set] = useState<"" | "go" | "end">("");
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined), stop = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const start = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.defaultPrevented && !a.href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank" || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || !/^https?:$/.test(u.protocol) || (u.pathname === location.pathname && u.search === location.search)) return;
      clearTimeout(wait.current); clearTimeout(stop.current);
      wait.current = setTimeout(() => set("go"), 140);
      stop.current = setTimeout(() => set(""), 12000);
    };
    document.addEventListener("click", start, true);
    return () => { document.removeEventListener("click", start, true); clearTimeout(wait.current); clearTimeout(stop.current); };
  }, []);
  useEffect(() => {
    clearTimeout(wait.current); clearTimeout(stop.current);
    set((s) => (s === "go" ? "end" : ""));
    const t = setTimeout(() => set(""), 420);
    return () => clearTimeout(t);
  }, [path, query]);
  return <div aria-hidden="true" className="route-line" data-on={on}><i /><b /></div>;
}
