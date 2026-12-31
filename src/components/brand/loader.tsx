"use client";
import { useEffect, useState } from "react";
import { arrived, onBytes } from "../three/bytes";
import { Monogram } from "./logo";

/**
 * One loader for the whole shop: the monogram, and a thread being pulled through the line under it by a needle.
 * `progress` is a real share of real files (0 to 1). Without one the thread simply travels; it never pretends to know.
 */
export function Loader({ size = "md", progress = null, className = "", label = "One moment", quiet }: { quiet?: boolean; size?: "sm" | "md" | "lg"; progress?: number | null; className?: string; label?: string }) {
  const w = { sm: "w-9", md: "w-16", lg: "w-36 md:w-48" }[size], line = { sm: "mt-3 w-14", md: "mt-5 w-32", lg: "mt-10 w-48 md:w-64" }[size];
  return (
    <div role={quiet ? undefined : "status"} className={`flex flex-col items-center ${className}`}>
      <Monogram className={`loader-mark ${w}`} />
      <span aria-hidden="true" className={`loader-line ${line}`} data-known={progress !== null || undefined} style={{ "--p": progress ?? 0 } as React.CSSProperties}><i /><b /></span>
      {!quiet && <span className="sr-only">{label}</span>}
    </div>
  );
}
/** How much of these files has arrived. Updates at most once a frame. */
export function useArrived(urls: string[], on: boolean) {
  const [p, set] = useState<number | null>(null), key = urls.join("|");
  useEffect(() => {
    if (!on || !urls.length) return;
    let raf = 0;
    const read = () => { raf = 0; set(arrived(urls)); }, off = onBytes(() => { raf ||= requestAnimationFrame(read); });
    read();
    return () => { off(); cancelAnimationFrame(raf); };
  }, [key, on]); // eslint-disable-line
  return p;
}
