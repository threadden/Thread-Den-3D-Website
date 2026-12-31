import { siteUrl } from "./config";

export class UserError extends Error { constructor(message: string, public status = 400) { super(message); } }
/** Rejects cross-site POSTs. Webhooks use signatures instead. */
export function sameOrigin(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (new URL(o).host !== host && o !== siteUrl()) throw new UserError("Request blocked.", 403);
}
export const api = (fn: (req: Request) => Promise<unknown>) => async (req: Request) => {
  try {
    if (req.method !== "GET") sameOrigin(req);
    return Response.json(await fn(req));
  } catch (e) {
    if (e instanceof SyntaxError) return Response.json({ error: "That request couldn't be read." }, { status: 400 });
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
};
