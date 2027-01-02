import { asc, count, eq } from "drizzle-orm";
import { CategoryManager, type CategoryRow } from "@/components/admin/category-manager";
import { H } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Categories" };

export default async function AdminCategoriesPage() {
  await requireAdmin();
  const db = await getDb();

  const [cats, prods, orderRefs] = await Promise.all([
    db.select().from(s.categories).orderBy(asc(s.categories.position), asc(s.categories.name)),
    db.select({ id: s.products.id, name: s.products.name, category: s.products.category }).from(s.products).orderBy(asc(s.products.name)),
    db
      .select({ category: s.products.category, n: count() })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .groupBy(s.products.category),
  ]);

  const orderMap = new Map<string, number>();
  for (const row of orderRefs) orderMap.set(row.category.toLowerCase(), Number(row.n));

  const rows: CategoryRow[] = cats.map((c) => {
    const mine = prods.filter((p) => p.category.toLowerCase() === c.slug.toLowerCase());
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      position: c.position,
      productCount: mine.length,
      orderItemCount: orderMap.get(c.slug.toLowerCase()) ?? 0,
      productNames: mine.map((p) => p.name),
    };
  });

  return (
    <>
      <H title={`Categories (${rows.length})`} />
      <p className="mb-8 max-w-[68ch] text-smoke">
        Manage store categories for T-shirts, pants, jerseys, hoodies, shirts, shorts, and future releases. Categories with assigned products cannot be deleted unless you reassign those products first.
      </p>
      <CategoryManager categories={rows} />
    </>
  );
}
