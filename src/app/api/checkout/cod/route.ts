import { z } from "zod";
import { clientIp, limited } from "@/lib/auth";
import { codReach } from "@/lib/cod";
import { api, UserError } from "@/lib/http";
import { address, parse } from "@/lib/validate";

/** Can this address pay in cash? Only decides what the checkout shows. The order itself is checked again when it is placed. */
export const POST = api(async (req) => {
  const b = parse(z.object({ address }), await req.json());
  if (await limited(`cod:${await clientIp()}`, 40, 3600)) throw new UserError("Too many address checks. Try again in an hour, or pay online.", 429);
  const { reach, says } = await codReach(b.address);
  return { cod: reach, says };
});
