import { adminOnly } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { savePhoto } from "@/lib/storage";

export const maxDuration = 60;
/** One photo per request, so a bad file or a dropped connection never costs the others. */
export const POST = api(async (req) => {
  await adminOnly();
  const f = (await req.formData().catch(() => { throw new UserError("The upload was cut off. Try again."); })).get("file");
  if (!(f instanceof File) || !f.size) throw new UserError("Choose a photo.");
  try { return await savePhoto(f); }
  catch (e) { if (e instanceof UserError) throw e; console.error("[photo] storage:", e); throw new UserError("The photo couldn't be saved to the shop's storage. Check the storage settings or free disk space, then try again.", 500); }
});
