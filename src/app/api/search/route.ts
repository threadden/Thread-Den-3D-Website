import { api } from "@/lib/http";
import { searchText } from "@/lib/search";
import { getProducts } from "@/lib/catalog";
export const dynamic = "force-dynamic";
export const GET = api(async () => (await getProducts()).map((p) => ({ id: p.id, slug: p.slug, name: p.name, category: p.category, price: p.price, image: p.colors[0].imageFront, words: searchText(p) })));
