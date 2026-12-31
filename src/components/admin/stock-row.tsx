"use client";
import { optionText } from "@/lib/config";
import Link from "next/link";
import { useActionState } from "react";
import { setStock } from "@/app/actions/admin";
import { Pill } from "./ui";
export function StockRow({ v }: { v: { id: string; pid: string; name: string; color: string; hex: string; size: string; sku: string; stock: number; low: number } }) {
  const [s, act, busy] = useActionState(setStock, {}), f = `f${v.id}`, i = "field !min-h-10 !w-24 !py-1";
  return <tr><td><Link href={`/admin/products/${v.pid}`} className="link">{v.name}</Link></td><td>{v.color && <span className="mr-2 inline-block size-3 rounded-full border border-black/30" style={{ background: v.hex }} />}{v.color || "No colour choice"}</td><td>{v.size}</td><td className="text-sm text-smoke">{v.sku}</td><td><form id={f} action={act}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="was" value={v.stock} /></form><input form={f} name="stock" type="number" min={0} defaultValue={v.stock} aria-label={`Stock of ${v.name}, ${optionText(v.color, v.size)}`} className={i} /></td><td><input form={f} name="low" type="number" min={0} defaultValue={v.low} aria-label="Low stock warning at" className={i} /></td><td className="w-56"><button form={f} className="link mr-3" disabled={busy}>{busy ? "Saving" : "Save"}</button>{s.error ? <span className="text-alert">{s.error}</span> : v.stock === 0 ? <Pill bad>Sold out</Pill> : v.stock <= v.low ? <Pill>Low</Pill> : null}</td></tr>;
}
