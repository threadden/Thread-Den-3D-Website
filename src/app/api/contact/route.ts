import { z } from "zod";
import { getDb, schema } from "@/db";
import { clientIp, limited } from "@/lib/auth";
import { tellShop } from "@/lib/email";
import { api, UserError } from "@/lib/http";
import { email, name, parse } from "@/lib/validate";
export const POST = api(async (req) => {
  const b = parse(z.object({ name, email, message: z.string().trim().min(10, "Tell us a little more so we can help.").max(4000) }), await req.json());
  if (await limited(`contact:${await clientIp()}`, 6, 3600)) throw new UserError("You've sent a few messages already. We'll reply to those first.", 429);
  await (await getDb()).insert(schema.contactMessages).values(b);
  tellShop(`Message from ${b.name}`, `${b.message}\n\nReply to ${b.email}`, "/admin/messages");
  return { ok: true };
});
