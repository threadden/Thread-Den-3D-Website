import type { Metadata } from "next";
import { Track } from "@/components/order/track";
import { Page } from "@/components/shell/page";
export const metadata: Metadata = { title: "Track an order", description: "See where your Thread Den order is." };
export default function P() { return <Page title="Track an order" lead="Your order number starts with TD and is in your confirmation email."><Track /></Page>; }
