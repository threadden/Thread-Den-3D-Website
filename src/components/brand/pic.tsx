"use client";
import Image, { type ImageProps } from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader } from "./loader";

type S = "wait" | "done" | "raw" | "gone";
/**
 * next/image with a quiet Thread Den placeholder. Put it in a positioned box and use `fill`.
 *  - first picture: the mark appears only if it takes longer than a moment
 *  - another colour: the old picture stays until the new one is ready, with a thread running underneath
 *  - a failed resize falls back to the original file, and a missing file leaves the mark, never a broken icon
 */
export function Pic({ className = "", still, src, alt, onSettled, ...p }: Omit<ImageProps, "src"> & { src: string; still?: boolean; /** The picture is on screen, or we know it never will be. */ onSettled?: () => void }) {
  const [st, set] = useState<{ src: string; s: S; last: string | null }>({ src, s: "wait", last: null });
  let now = st;
  if (st.src !== src) { now = { src, s: "wait", last: st.s === "done" || st.s === "raw" ? st.src : st.last }; set(now); }
  const { s, last } = now, to = (n: S) => set((x) => (x.src === src && x.s !== n ? { ...x, s: n, last: n === "done" ? null : x.last } : x));
  const seen = useCallback((el: HTMLImageElement | null) => { if (el?.complete && el.naturalWidth) set((x) => (x.src === src && x.s === "wait" ? { ...x, s: "done", last: null } : x)); }, [src]);
  const tell = useRef(onSettled); tell.current = onSettled;
  useEffect(() => { if (s === "done" || s === "gone") tell.current?.(); }, [s, src]);
  return (
    <>
      {last && last !== src && <><Image {...p} src={last} alt="" className={className} /><span aria-hidden="true" className="pic-wait loader-line !absolute inset-x-[30%] bottom-3"><i /><b /></span></>}
      {!last && s !== "done" && s !== "raw" && !still && <span className="pic-wait pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true"><Loader quiet size="sm" className={s === "gone" ? "opacity-30 [&_.loader-line]:invisible" : "opacity-45"} /></span>}
      {s !== "gone" && <Image key={src + (s === "raw")} {...p} src={src} alt={alt} ref={seen} unoptimized={s === "raw" || p.unoptimized} className={`${className} ${last ? "!opacity-0" : ""}`} onLoad={() => { if (s === "wait") to("done"); else { set((x) => ({ ...x, last: null })); tell.current?.(); } }} onError={() => to(s === "wait" ? "raw" : "gone")} />}
      {s === "gone" && <span className="sr-only">{alt}</span>}
    </>
  );
}
