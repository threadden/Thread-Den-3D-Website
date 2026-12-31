"use client";
import { useActionState } from "react";
import { saveCoupon } from "@/app/actions/admin";
import { keep } from "../ui/keep";
import { Field, Note, Submit } from "../ui/form";
export function CouponForm() { const [s, act, wait] = useActionState(saveCoupon, {}); return <form key={s.ok} onSubmit={keep(act)} className="space-y-4 self-start border border-ink p-4"><h2 className="text-lg font-semibold">New coupon</h2><Note state={s} /><Field label="Code" name="code" required maxLength={20} autoComplete="off" /><Field label="Discount (%)" name="percent" type="number" min={1} max={90} required /><Field label="Minimum order (₹, optional)" name="minOrder" inputMode="decimal" /><Field label="Biggest discount (₹, optional)" name="maxDiscount" inputMode="decimal" /><Field label="Last day (optional)" name="expiresAt" type="date" /><Field label="Total uses (optional)" name="usageLimit" type="number" min={1} /><Submit wait={wait} className="w-full">Create coupon</Submit></form>; }
