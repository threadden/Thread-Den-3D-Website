import type { Metadata } from "next";
import Link from "next/link";
import { Help } from "@/components/shell/help";
import { Page, Prose } from "@/components/shell/page";
import { STORE, rupees } from "@/lib/config";
import { codReady, shopLocation } from "@/lib/distance";
export const metadata: Metadata = { title: "Shipping information", description: "What delivery costs, when we pack and how to follow your parcel.", alternates: { canonical: "/shipping" } };
export const dynamic = "force-dynamic"; // follows the cash on delivery settings
export default function P() {
  const shop = shopLocation();
  return (
    <Page title="Shipping information">
      <Prose>
        <p>We deliver across India.</p>
        <h2>What it costs</h2><p>Free on orders of {rupees(STORE.freeShippingFrom)} and above. Below that, {rupees(STORE.shippingFee)}. You see the exact amount in your bag before you pay.</p>
        <h2>When it leaves</h2><p>Orders are packed within two working days. We email you a tracking number as soon as yours is with the courier.</p>
        <h2>Following your parcel</h2><p>Use your order number and email on the <Link href="/track">Track an order</Link> page. If you have an account, every order is listed there too.</p>
        {codReady() && "at" in shop && <><h2>Cash on delivery</h2><p>Only for delivery addresses within {shop.radiusKm} km of us, measured in a straight line. Enter your address at checkout and the option appears if we can offer it. If we can&apos;t place your address on the map for certain, please pay online.</p></>}
        <h2>Cancelling</h2><p>You can cancel from your order page until the parcel is packed. If it is already packed, send the request anyway and we will try to stop it. The rest is in our <Link href="/refund-policy">cancellation and refund policy</Link>.</p>
      </Prose>
      <Help />
    </Page>
  );
}
