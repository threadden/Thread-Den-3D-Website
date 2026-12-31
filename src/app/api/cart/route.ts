import { z } from "zod";
import { api } from "@/lib/http";
import { quote } from "@/lib/orders";
import { razorpayReady } from "@/lib/razorpay";
import { lines, parse } from "@/lib/validate";

export const POST = api(async (req) => {
  const b = parse(z.object({ lines, code: z.string().max(40).optional() }), await req.json());
  return { ...(await quote(b.lines, b.code)), onlinePayment: razorpayReady() };
});
