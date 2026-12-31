"use client";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef } from "react";

/** Side or top panel with focus kept inside, Escape to close and focus returned afterwards. */
export function Sheet({ open, onClose, label, from = "right", children, className = "" }: { open: boolean; onClose: () => void; label: string; from?: "right" | "left" | "top"; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => (ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current)?.focus(), 30);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,select,textarea,[tabindex="0"]')].filter((x) => x.offsetParent);
      const [a, z] = [f[0], f[f.length - 1]];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); }
    };
    addEventListener("keydown", key);
    return () => { clearTimeout(t); removeEventListener("keydown", key); back?.focus({ preventScroll: true }); };
  }, [open]); // eslint-disable-line
  const shut = { right: { x: "100%" }, left: { x: "-100%" }, top: { y: "-100%" } }[from];
  const pos = { right: "right-0 top-0 h-dvh w-full max-w-[30rem]", left: "left-0 top-0 h-dvh w-full max-w-[34rem]", top: "inset-x-0 top-0 max-h-dvh" }[from];
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" data-lenis-prevent>
          <motion.div className="absolute inset-0 bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`absolute flex flex-col overflow-y-auto overscroll-contain bg-paper outline-none ${pos} ${className}`} initial={shut} animate={{ x: 0, y: 0 }} exit={shut} transition={{ type: "tween", duration: 0.5, ease: [0.22, 0.8, 0.24, 1] }}>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
export const CloseButton = ({ onClick, label = "Close" }: { onClick: () => void; label?: string }) => <button type="button" onClick={onClick} aria-label={label} className="-mr-3 grid size-12 place-items-center"><X strokeWidth={1.5} /></button>;
