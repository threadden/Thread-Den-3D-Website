"use client";
/** Colour choices as paper swing tags hanging on thread. */
export function SwingTags({ colors, value, onChange, className = "" }: { colors: { name: string; hex: string; ink: string }[]; value: number; onChange: (i: number) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Colour" className={`flex items-start gap-1.5 md:gap-2 ${className}`}
      onKeyDown={(e) => { const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); const n = (value + d + colors.length) % colors.length; onChange(n); (e.currentTarget.children[n] as HTMLElement).focus(); }}>
      {colors.map((c, i) => (
        <button key={c.name} type="button" role="radio" aria-checked={i === value} aria-label={c.name} tabIndex={i === value ? 0 : -1} onClick={() => onChange(i)} className="tag group flex flex-col items-center" style={{ animationDelay: `${i * 0.07}s, ${0.7 + i * 0.35}s` }}>
          <span className="w-px bg-ink transition-[height] duration-500 ease-cloth" style={{ height: `calc(var(--string, 3rem) + ${i === value ? "1.6rem" : (i % 2) * 0.7 + "rem"})` }} />
          <span className="relative flex h-[5.2rem] w-10 items-end justify-center pb-2 pt-5 shadow-[0_6px_14px_-6px_rgb(0_0_0/.45)] md:h-24 md:w-12" style={{ background: c.hex, color: c.ink, clipPath: "polygon(22% 0,78% 0,100% 13%,100% 100%,0 100%,0 13%)" }}>
            <span className="absolute left-1/2 top-2 size-1.5 -translate-x-1/2 rounded-full bg-wall" />
            <span className="text-[0.72rem] font-medium [writing-mode:vertical-rl]">{c.name}</span>
          </span>
          <span className={`mt-1.5 h-0.5 w-6 bg-ink transition-opacity ${i === value ? "" : "opacity-0"}`} />
        </button>
      ))}
    </div>
  );
}
