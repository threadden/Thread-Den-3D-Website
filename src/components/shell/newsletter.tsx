"use client";
import { ArrowRight } from "lucide-react";
import { useId, useRef, useState } from "react";
import { send } from "@/lib/store";
import { Working } from "../ui/form";

const LOOKS_RIGHT = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function Newsletter() {
  const [s, set] = useState<{ k: "idle" | "busy" | "ok" | "bad"; m?: string }>({ k: "idle" }), id = useId(), box = useRef<HTMLInputElement>(null);
  const bad = (m: string) => { set({ k: "bad", m }); box.current?.focus(); };
  if (s.k === "ok") return <div role="status" className="page"><p className="title text-2xl">{s.m}</p><p className="mt-3 text-chalk/70">The next drop will reach your inbox first.</p></div>;
  return (
    <form noValidate className="w-full" onSubmit={(e) => {
      e.preventDefault();
      const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
      if (!email) return bad("Enter your email address.");
      if (!LOOKS_RIGHT.test(email)) return bad("That doesn't look like an email address. Try name@example.com.");
      set({ k: "busy" });
      send<{ known?: boolean }>("/api/newsletter", { email }).then((r) => set({ k: "ok", m: r.known ? "You're already on the list." : "You're on the list." })).catch((x: Error) => bad(x.message));
    }}>
      <label htmlFor={id} className="sr-only">Email address</label>
      <div className="flex items-stretch border-b border-chalk/40 transition-colors duration-500 focus-within:border-chalk hover:border-chalk/80">
        <input ref={box} id={id} name="email" type="email" autoComplete="email" inputMode="email" placeholder="Email address" onChange={() => s.k === "bad" && set({ k: "idle" })} aria-invalid={s.k === "bad"} aria-describedby={`${id}-n`} className="h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-chalk/55" />
        <button className="group/join flex shrink-0 items-center gap-2.5 pl-5 font-medium disabled:opacity-80" disabled={s.k === "busy"}>{s.k === "busy" ? <Working>Subscribing</Working> : <>Subscribe<ArrowRight size={17} strokeWidth={1.5} aria-hidden="true" className="transition-transform duration-500 ease-cloth group-hover/join:translate-x-1" /></>}</button>
      </div>
      <p id={`${id}-n`} role={s.k === "bad" ? "alert" : undefined} className="mt-3 min-h-6 text-[0.8125rem]">{s.k === "bad" ? <span className="border-l-2 border-chalk pl-3 font-medium">{s.m}</span> : <span className="text-chalk/60">One email per drop. Write to us any time to leave the list.</span>}</p>
    </form>
  );
}
