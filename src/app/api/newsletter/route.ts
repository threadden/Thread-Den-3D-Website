import { z } from "zod";
import { getDb, schema } from "@/db";
import { clientIp, limited } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { email, parse } from "@/lib/validate";
export const POST = api(async (req) => {
  const b = parse(z.object({ email }), await req.json());
  if (await limited(`news:${await clientIp()}`, 10, 3600)) throw new UserError("Too many tries. Come back in an hour.", 429);
  const added = await (await getDb()).insert(schema.newsletter).values({ email: b.email }).onConflictDoNothing().returning();
  return { ok: true, known: !added.length };
});
