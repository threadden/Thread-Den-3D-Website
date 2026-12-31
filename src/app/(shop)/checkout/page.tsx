import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { getDb, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { codReady } from "@/lib/distance";
import { waReady } from "@/lib/whatsapp";
import { razorpayReady } from "@/lib/razorpay";
export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default async function Page() {
  const u = await getUser();
  const saved = u ? await (await getDb()).select().from(schema.addresses).where(eq(schema.addresses.userId, u.id)).orderBy(desc(schema.addresses.isDefault)) : [];
  return <CheckoutForm online={razorpayReady()} codOn={codReady()} whatsapp={waReady()} user={u && { name: u.name, email: u.email, phone: u.phone ?? "" }} saved={saved.map(({ id, name, phone, line1, line2, city, state, pin }) => ({ id, name, phone, line1, line2: line2 ?? "", city, state, pin }))} />;
}
