"use client";
import { useState } from "react";
import { send, useShop } from "@/lib/store";
import { Area, Field, Working } from "../ui/form";
export function ContactForm() {
  const me = useShop((s) => s.me), [s, set] = useState<{ busy?: boolean; bad?: string; ok?: boolean }>({});
  if (s.ok) return <p role="status" className="title text-3xl">Message sent. We&apos;ll reply by email.</p>;
  return <form key={me?.email} noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); set({ busy: true }); send("/api/contact", Object.fromEntries(new FormData(e.currentTarget))).then(() => set({ ok: true })).catch((x: Error) => set({ bad: x.message })); }}><Field label="Name" name="name" autoComplete="name" defaultValue={me?.name} /><Field label="Email" name="email" type="email" autoComplete="email" defaultValue={me?.email} /><Area label="Message" name="message" maxLength={4000} hint="Include your order number if it's about an order." />{s.bad && <p role="alert" className="font-medium text-alert">{s.bad}</p>}<button className="btn" disabled={s.busy}>{s.busy ? <Working>Sending</Working> : "Send message"}</button></form>;
}
