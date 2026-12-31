/** Shop rules in one place. Change them here and every page, email and total follows. */
export const STORE = {
  name: "Thread Den",
  tagline: "Wear your story",
  line: "Define Your Style. Wear Your Identity.",
  instagram: "https://www.instagram.com/thread._.den/",
  instagramName: "thread._.den",
  email: "threaddenofficial@gmail.com",
  phone: "9710010989",
  phoneShown: "+91 9710010989",
  address: ["No : 18/B4, EAR Builders & Promoters,", "Rasathinagar, Nallambakkam,", "Chennai - 600127, Tamil Nadu, India."],
  maps: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("18/B4, EAR Builders & Promoters, Rasathinagar, Nallambakkam, Chennai, Tamil Nadu 600127, India"),
  freeShippingFrom: 149900, // paise
  shippingFee: 7900,
  /** The law asks shops to name the person who handles complaints. Fill in the name and it appears in the refund policy. */
  grievanceOfficer: "",
  holdMinutes: 30, // how long an unpaid online order keeps its stock
  maxQty: 10,
};

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export const CATEGORIES = [
  { id: "tees", name: "T-shirts" },
  { id: "long-sleeves", name: "Long sleeves" },
  { id: "tanks", name: "Tanks" },
  { id: "sweatshirts", name: "Sweatshirts" },
  { id: "hoodies", name: "Hoodies" },
  { id: "accessories", name: "Accessories" },
] as const;

export const COLLECTIONS = [
  { id: "new", name: "New arrivals", line: "Fresh off the hanger." },
  { id: "best-sellers", name: "Best sellers", line: "The ones people come back for." },
  { id: "oversized", name: "Oversized", line: "Boxy bodies, dropped shoulders." },
  { id: "graphic", name: "Graphic tees", line: "Drawn in-house, printed in one ink." },
  { id: "limited", name: "Limited edition", line: "One run. No restock." },
  { id: "trending", name: "Trending now", line: "Our pick of what to wear right now." },
] as const;

export const KINDS = [
  { id: "photo", name: "My photos, with an optional AI 3D model" },
  { id: "tee", name: "Oversized T-shirt" },
  { id: "tank", name: "Tank" },
  { id: "longsleeve", name: "Long sleeve" },
  { id: "crewneck", name: "Crewneck sweatshirt" },
  { id: "hoodie", name: "Hoodie" },
  { id: "tote", name: "Tote bag" },
  { id: "custom", name: "One uploaded 3D model for every colour" },
] as const;

export const BADGES = ["New", "Trending", "Limited Edition"] as const;
/** Garments the shop can draw by itself. Everything else needs photos or a model. */
export const isBuiltIn = (kind: string) => ["tee", "tank", "longsleeve", "crewneck", "hoodie", "tote"].includes(kind);
export const ANGLES = [
  { id: "front", name: "Front" }, { id: "back", name: "Back" }, { id: "left", name: "Left side" }, { id: "right", name: "Right side" },
  { id: "other", name: "Another angle" }, { id: "detail", name: "Close-up or worn (photo only)" },
] as const;
/** "Black, M", or just "M" when the product has no colour choice. */
export const optionText = (color: string | null | undefined, size: string) => [color, size].filter(Boolean).join(", ");
export const productHref = (slug: string, color?: string | null) => `/product/${slug}${color ? `?color=${encodeURIComponent(color)}` : ""}`;
export const SIZES = ["S", "M", "L", "XL", "XXL"] as const;

export const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

export const ORDER_STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment", confirmed: "Confirmed", packed: "Packed", shipped: "Shipped",
  out_for_delivery: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled", returned: "Returned",
};
/** What a customer can report after delivery. Change of mind and size are not here: the shop doesn't take those back. */
export const PROBLEMS = [
  { id: "faulty", name: "Damaged or faulty" }, { id: "wrong", name: "Wrong item, size or colour sent" }, { id: "different", name: "Not as described or shown" },
  { id: "missing", name: "Something is missing" }, { id: "late", name: "It arrived later than promised" }, { id: "other", name: "Something else" },
] as const;
export const PAYMENT_STATUS: Record<string, string> = {
  pending: "Not paid", paid: "Paid", cod_due: "Cash due on delivery", failed: "Failed", refund_due: "Refund due", refunded: "Refunded",
};
/** Which statuses an admin can move an order to next. */
export const NEXT_STATUS: Record<string, string[]> = {
  pending_payment: ["cancelled"], confirmed: ["packed", "cancelled"], packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "returned"], out_for_delivery: ["delivered", "returned"], delivered: ["returned"], cancelled: [], returned: [],
};

/** Garment measurements in cm, taken from the 3D patterns at size L and graded 3 cm per size. */
export const SIZE_CHARTS: Record<string, { cols: string[]; rows: Record<string, number[]> }> = Object.fromEntries(
  Object.entries({ tee: [61, 73.5, 46], tank: [58, 72, 24], longsleeve: [59, 73.5, 80], crewneck: [62, 70, 80], hoodie: [64, 71, 80] } as Record<string, number[]>).map(([k, [w, l, s]]) => [
    k,
    { cols: ["Width", "Length", "Centre neck to cuff"], rows: Object.fromEntries(SIZES.map((z, i) => [z, [w + (i - 2) * 3, l + (i - 2) * 2, s + (i - 2) * 1.5]])) },
  ]),
);

export const rupees = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
