import { z } from "zod";
import { STATES } from "./config";
import { UserError } from "./http";

const text = (label: string, max = 120) => z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);
export const email = z.string({ error: "Enter your email." }).trim().toLowerCase().pipe(z.email("Enter a valid email, like name@example.com."));
export const phone = z.string({ error: "Enter your mobile number." }).transform((s) => s.replace(/[\s-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "")).pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number."));
export const password = z.string({ error: "Enter a password." }).min(10, "Use at least 10 characters.").max(200, "Keep it under 200 characters.");
export const address = z.object({
  line1: text("your street address", 200), line2: z.string().trim().max(200).optional(), city: text("your city", 80),
  state: z.enum(STATES as [string, ...string[]], { error: "Choose your state." }), pin: z.string({ error: "Enter your PIN code." }).trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code."),
});
export const name = text("your name", 100);
export const lines = z.array(z.object({ variantId: z.uuid(), qty: z.number().int().min(1).max(10) })).max(50);
export const checkout = z.object({ name, email, phone, address, method: z.enum(["razorpay", "cod"]), code: z.string().max(40).optional(), ref: z.uuid().optional(), expect: z.number().int().min(0).optional(), whatsapp: z.boolean().optional(), lines: lines.min(1, "Your bag is empty.") });

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  return r.data;
}
export function fieldErrors(e: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of e.issues) out[i.path.join(".")] ??= i.message;
  return out;
}
