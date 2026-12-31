"use client";
import { useActionState, useState } from "react";
import { moveOrder } from "@/app/actions/admin";
import { ORDER_STATUS } from "@/lib/config";
import { keep } from "../ui/keep";
import { Area, Field, Note, Select, Submit } from "../ui/form";
export function MoveOrder({ id, next }: { id: string; next: string[] }) {
  const [s, act, wait] = useActionState(moveOrder, {}), [to, setTo] = useState(next[0]), v = next.includes(to) ? to : next[0];
  return <form onSubmit={keep(act)} className="space-y-3 border border-ink p-4"><h2 className="font-semibold">Update order</h2><Note state={s} /><input type="hidden" name="id" value={id} /><Select label="Move to" name="status" value={v} onChange={(e) => setTo(e.target.value)}>{next.map((n) => <option key={n} value={n}>{ORDER_STATUS[n]}</option>)}</Select>{v === "shipped" && <><Field label="Courier" name="carrier" placeholder="Delhivery" /><Field label="Tracking number" name="trackingNumber" /></>}<Area label="Note to customer (optional)" name="note" maxLength={500} className="[&_textarea]:!min-h-20" /><Submit wait={wait} className="w-full">{v === "cancelled" ? "Cancel order" : `Mark as ${ORDER_STATUS[v].toLowerCase()}`}</Submit></form>;
}
