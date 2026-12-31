import { ORDER_STATUS } from "@/lib/config";
const STEPS = ["confirmed", "packed", "shipped", "out_for_delivery", "delivered"];
/** Order progress as a line of stitching: sewn behind you, loose ahead. */
export function Progress({ status }: { status: string }) {
  const at = status === "returned" ? 4 : STEPS.indexOf(status);
  if (at < 0) return null;
  return <ol className="grid grid-cols-5 gap-0" aria-label={`Order progress: ${ORDER_STATUS[status]}`}>{STEPS.map((s, i) => <li key={s} aria-current={i === at ? "step" : undefined} className={i > at ? "text-smoke" : ""}><div className="flex h-4 items-center"><span className={`size-3 shrink-0 rounded-full border-2 border-current ${i <= at ? "bg-current" : ""}`} />{i < 4 && <span className={`flex-1 ${i < at ? "stitch" : "border-t border-line"}`} />}</div><span className={`mt-2 block pr-2 text-sm leading-tight ${i === at ? "font-semibold" : ""}`}>{ORDER_STATUS[s]}</span></li>)}</ol>;
}
