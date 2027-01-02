/** Search shared by the search panel and the shop page: spelling variants, everyday words, word starts and one-letter typos. */
const SAME: [RegExp, string][] = [
  [/\bt[\s-]?shirts?\b/g, "tee"], [/\blong[\s-]?sleeves?\b|\bfull[\s-]?sleeves?\b/g, "longsleeve"], [/\bhood(y|ies|ie)s?\b/g, "hoodie"],
  [/\bsweat[\s-]?shirts?\b|\bcrew[\s-]?necks?\b|\bjumpers?\b/g, "sweatshirt"], [/\btank[\s-]?tops?\b|\bsleeveless\b|\bvests?\b/g, "tank"], [/\b(tote[\s-]?bags?|bags?)\b/g, "tote"],
  [/\b(pants?|trousers?|joggers?|cargos?|jeans?|bottoms?)\b/g, "pant"], [/\bjerseys?\b/g, "jersey"], [/\bshirts?\b/g, "shirt"], [/\bshorts?\b/g, "short"],
  [/\bgr[ae]y\b/g, "charcoal"], [/\b(red|maroon)\b/g, "madder"], [/\b(olive|green)\b/g, "moss"], [/\bblue\b/g, "slate"], [/\b(white|cream|off[\s-]?white)\b/g, "bone"], [/\bbeige\b/g, "stone"],
];
const words = (s: string) => SAME.reduce((t, [a, b]) => t.replace(a, b), s.toLowerCase()).split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w));
/** True when one added, missing, changed or swapped letter separates the two. */
function close(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
export type Findable = { name: string; category: string; story: string; collections: string[]; colors: { name: string }[] };
export const searchText = (p: Findable) => [p.name, p.category.replace(/-/g, " "), p.story, ...p.collections, ...p.colors.map((c) => c.name)].join(" ");
/** 0 = no match. Higher = better: a word in the name counts most. */
export function score(query: string, text: string, name: string) {
  const q = words(query), t = words(text), n = words(name);
  if (!q.length) return 1;
  let total = 0;
  for (const w of q) {
    const s = n.includes(w) ? 6 : n.some((x) => x.startsWith(w)) ? 5 : t.includes(w) ? 3 : t.some((x) => x.startsWith(w)) ? 2 : w.length > 3 && n.some((x) => close(w, x)) ? 1.5 : w.length > 4 && t.some((x) => close(w, x)) ? 1 : 0;
    if (!s) return 0;
    total += s;
  }
  return total;
}
