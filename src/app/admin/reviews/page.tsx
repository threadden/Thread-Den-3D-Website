import { asc, count, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Star } from "lucide-react";
import Link from "next/link";
import { ReviewActions } from "@/components/admin/review-actions";
import { H, Pill, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import type { ReviewStatus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { REVIEW_STATUS_LABEL } from "@/lib/reviews";

export const metadata = { title: "Customer Reviews" };

const FILTERS = ["all", "pending", "approved", "rejected"] as const;
type Filter = (typeof FILTERS)[number];

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdmin();
  const { status: rawStatus } = await searchParams;
  const active: Filter = FILTERS.includes(rawStatus as Filter) ? (rawStatus as Filter) : "all";

  const db = await getDb();
  const moderator = alias(s.users, "moderator");

  const [countRows, rows, firstColors] = await Promise.all([
    db.select({ status: s.reviews.status, n: count() }).from(s.reviews).groupBy(s.reviews.status),
    db
      .select({
        r: s.reviews,
        productId: s.products.id,
        productName: s.products.name,
        slug: s.products.slug,
        userName: s.users.name,
        userEmail: s.users.email,
        modEmail: moderator.email,
      })
      .from(s.reviews)
      .leftJoin(s.products, eq(s.products.id, s.reviews.productId))
      .leftJoin(s.users, eq(s.users.id, s.reviews.userId))
      .leftJoin(moderator, eq(moderator.id, s.reviews.moderatedBy))
      .where(active === "all" ? undefined : eq(s.reviews.status, active as ReviewStatus))
      .orderBy(desc(s.reviews.createdAt))
      .limit(300),
    db
      .select({ productId: s.productColors.productId, imageFront: s.productColors.imageFront })
      .from(s.productColors)
      .orderBy(asc(s.productColors.position)),
  ]);

  const imgMap = new Map<string, string>();
  for (const c of firstColors) {
    if (c.imageFront && !imgMap.has(c.productId)) imgMap.set(c.productId, c.imageFront);
  }

  const byStatus: Record<string, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const row of countRows) byStatus[row.status] = Number(row.n);
  const totalAll = byStatus.pending + byStatus.approved + byStatus.rejected;

  const counts: Record<Filter, number> = {
    all: totalAll,
    pending: byStatus.pending,
    approved: byStatus.approved,
    rejected: byStatus.rejected,
  };

  return (
    <>
      <H title="CUSTOMER REVIEWS">
        {byStatus.pending > 0 && (
          <Pill strong>{byStatus.pending} pending approval</Pill>
        )}
      </H>

      <p className="mb-6 max-w-[66ch] text-smoke">
        Only <strong className="font-semibold text-ink">Approved</strong> reviews appear publicly on product pages and count toward ratings. Pending and rejected reviews stay hidden from customers.
      </p>

      <nav aria-label="Filter reviews by status" className="mb-6 flex flex-wrap gap-2 border-b border-line pb-4">
        {FILTERS.map((f) => {
          const isCurrent = active === f;
          const label = f === "all" ? "All reviews" : REVIEW_STATUS_LABEL[f];
          return (
            <Link
              key={f}
              href={f === "all" ? "/admin/reviews" : `/admin/reviews?status=${f}`}
              aria-current={isCurrent ? "page" : undefined}
              className={`px-3.5 py-2 text-sm font-medium transition-colors ${
                isCurrent ? "bg-ink text-chalk" : "bg-wall text-ink hover:bg-line"
              }`}
            >
              {label} ({counts[f]})
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <p className="border-t border-line py-12 text-smoke">
          {active === "all" ? "No customer reviews yet." : `No ${active} reviews right now.`}
        </p>
      ) : (
        <div className="space-y-4">
          {rows.map(({ r, productId, productName, slug, userName, userEmail, modEmail }) => {
            const img = productId ? imgMap.get(productId) : undefined;
            const labelName = productName || r.productName || "Deleted product";
            const customerName = r.guestName || userName || "Customer";
            const isGuest = !r.userId;
            return (
              <article
                key={r.id}
                className={`border bg-chalk/60 p-4 sm:p-5 ${
                  r.status === "pending"
                    ? "border-[#b8944f]"
                    : r.status === "rejected"
                      ? "border-line opacity-80"
                      : "border-line"
                }`}
              >
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex min-w-0 gap-4">
                    <div className="relative h-24 w-18 shrink-0 overflow-hidden bg-wall">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={labelName} className="h-full w-full object-cover object-top" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] uppercase tracking-wider text-smoke">TD</div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill strong={r.status === "approved"} bad={r.status === "rejected"}>
                          {REVIEW_STATUS_LABEL[r.status] ?? r.status}
                        </Pill>
                        {r.verified ? (
                          <span className="inline-block border border-[#b8944f] px-2 py-0.5 text-xs font-medium text-ink">
                            Verified purchase
                          </span>
                        ) : (
                          <span className="inline-block bg-wall px-2 py-0.5 text-xs text-smoke">Unverified</span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-sm font-medium tabular-nums" aria-label={`${r.rating} out of 5`}>
                          {[1, 2, 3, 4, 5].map((i) => (
                            <Star
                              key={i}
                              size={14}
                              strokeWidth={1.5}
                              className={i <= r.rating ? "text-[#b8944f]" : "text-line"}
                              fill={i <= r.rating ? "#c5a059" : "none"}
                            />
                          ))}
                          <span className="ml-1">{r.rating} of 5</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                        {slug ? (
                          <Link href={`/product/${slug}#reviews`} className="link font-semibold text-ink">
                            {labelName}
                          </Link>
                        ) : (
                          <span className="font-semibold text-smoke">{labelName} (removed)</span>
                        )}
                        <span className="text-smoke">
                          by <strong className="font-medium text-ink">{customerName}</strong>
                          {isGuest ? " (guest via feedback page)" : userEmail ? ` (${userEmail})` : ""}
                        </span>
                        {r.orderNumber && (
                          <Link href={`/admin/orders/${r.orderNumber}`} className="link text-smoke hover:text-ink">
                            Order {r.orderNumber}
                          </Link>
                        )}
                        <span className="text-smoke">{day(r.createdAt)}</span>
                      </div>

                      {r.title && <h2 className="text-base font-semibold text-ink">{r.title}</h2>}
                      <p className="max-w-[68ch] whitespace-pre-line text-sm leading-relaxed text-ink">{r.body}</p>

                      {r.moderatedAt && (
                        <p className="text-xs text-smoke">
                          {r.status === "approved" ? "Approved" : r.status === "rejected" ? "Rejected" : "Updated"}
                          {modEmail ? ` by ${modEmail}` : ""} on {day(r.moderatedAt)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 border-t border-line pt-3 md:border-0 md:pt-0">
                    <ReviewActions
                      id={r.id}
                      status={r.status}
                      customerName={customerName}
                      productName={labelName}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
