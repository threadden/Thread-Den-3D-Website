import { boolean, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uuid } from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (n: string) => timestamp(n, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();

export type Print = { url: string; w: number; x: number; y: number };
export type Angle = "front" | "back" | "left" | "right" | "other" | "detail";
export type Address = { line1: string; line2?: string; city: string; state: string; pin: string };

export const users = pgTable("users", {
  id: id(), email: text("email").notNull(), name: text("name").notNull(), phone: text("phone"),
  passwordHash: text("password_hash").notNull(), role: text("role").$type<"customer" | "admin">().notNull().default("customer"), createdAt: created(),
});
export const sessions = pgTable("sessions", { id: text("id").primaryKey(), userId: uuid("user_id").notNull(), expiresAt: at("expires_at").notNull(), createdAt: created() });
export const passwordResets = pgTable("password_resets", { tokenHash: text("token_hash").primaryKey(), userId: uuid("user_id").notNull(), expiresAt: at("expires_at").notNull(), usedAt: at("used_at") });
export const addresses = pgTable("addresses", {
  id: id(), userId: uuid("user_id").notNull(), name: text("name").notNull(), phone: text("phone").notNull(), line1: text("line1").notNull(), line2: text("line2"),
  city: text("city").notNull(), state: text("state").notNull(), pin: text("pin").notNull(), isDefault: boolean("is_default").notNull().default(false), createdAt: created(),
});
export const categories = pgTable("categories", {
  id: id(), name: text("name").notNull(), slug: text("slug").notNull(),
  description: text("description").notNull().default(""), position: integer("position").notNull().default(0),
  createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
export const products = pgTable("products", {
  id: id(), slug: text("slug").notNull(), name: text("name").notNull(), description: text("description").notNull().default(""), story: text("story").notNull().default(""),
  category: text("category").notNull(), kind: text("kind").notNull(), fabric: text("fabric").notNull().default(""), care: text("care").notNull().default(""), fit: text("fit").notNull().default(""),
  price: integer("price").notNull(), compareAt: integer("compare_at"), badge: text("badge"), collections: text("collections").array().notNull().default([]),
  featured: boolean("featured").notNull().default(false), status: text("status").$type<"active" | "draft" | "archived">().notNull().default("active"), popularity: integer("popularity").notNull().default(0),
  printFront: jsonb("print_front").$type<Print>(), printBack: jsonb("print_back").$type<Print>(), modelUrl: text("model_url"), modelTints: boolean("model_tints").notNull().default(true),
  sku: text("sku"), brand: text("brand").notNull().default(""), costPrice: integer("cost_price"), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
export const productColors = pgTable("product_colors", {
  id: id(), productId: uuid("product_id").notNull(), name: text("name").notNull(), hex: text("hex").notNull(), ink: text("ink").notNull().default("#ECE8DF"),
  imageFront: text("image_front"), imageBack: text("image_back"), modelUrl: text("model_url"), position: integer("position").notNull().default(0),
  isDefault: boolean("is_default").notNull().default(false), modelSource: text("model_source").$type<"ai" | "upload">(), modelJob: uuid("model_job"), modelYaw: real("model_yaw").notNull().default(0), photosOnly: boolean("photos_only").notNull().default(false),
});
export const productImages = pgTable("product_images", { id: id(), productId: uuid("product_id").notNull(), url: text("url").notNull(), alt: text("alt").notNull().default(""), position: integer("position").notNull().default(0), colorId: uuid("color_id"), angle: text("angle").$type<Angle>().notNull().default("other"), original: text("original") });
export const variants = pgTable("variants", {
  id: id(), productId: uuid("product_id").notNull(), colorId: uuid("color_id").notNull(), size: text("size").notNull(), sku: text("sku").notNull(),
  stock: integer("stock").notNull().default(0), lowStockAt: integer("low_stock_at").notNull().default(4), active: boolean("active").notNull().default(true),
});
export const modelJobs = pgTable("model_jobs", {
  id: id(), productId: uuid("product_id").notNull(), colorId: uuid("color_id").notNull(), source: text("source").$type<"ai" | "upload">().notNull().default("ai"), provider: text("provider").notNull(), providerTask: text("provider_task"),
  status: text("status").$type<JobStatus>().notNull().default("waiting"), approval: text("approval").$type<"pending" | "approved" | "rejected">().notNull().default("pending"), progress: integer("progress"), ahead: integer("ahead"),
  photos: jsonb("photos").$type<{ url: string; angle: Angle }[]>().notNull().default([]), modelUrl: text("model_url"), bytes: integer("bytes"), triangles: integer("triangles"), yaw: real("yaw").notNull().default(0),
  error: text("error"), errorKind: text("error_kind"), canResume: boolean("can_resume").notNull().default(false), tries: integer("tries").notNull().default(0), credits: integer("credits"), createdBy: uuid("created_by"),
  createdAt: created(), startedAt: at("started_at"), finishedAt: at("finished_at"), decidedAt: at("decided_at"), nextCheck: at("next_check").notNull().defaultNow(), lockedUntil: at("locked_until"),
});
export type JobStatus = "waiting" | "processing" | "saving" | "ready" | "failed" | "cancelled";
export const coupons = pgTable("coupons", {
  code: text("code").primaryKey(), percent: integer("percent").notNull(), minOrder: integer("min_order").notNull().default(0), maxDiscount: integer("max_discount"),
  expiresAt: at("expires_at"), usageLimit: integer("usage_limit"), used: integer("used").notNull().default(0), active: boolean("active").notNull().default(true), createdAt: created(),
});
export const orders = pgTable("orders", {
  id: id(), number: text("number").notNull(), userId: uuid("user_id"), accessHash: text("access_hash").notNull(), name: text("name").notNull(), email: text("email").notNull(), phone: text("phone").notNull(),
  address: jsonb("address").$type<Address>().notNull(), subtotal: integer("subtotal").notNull(), discount: integer("discount").notNull().default(0), shipping: integer("shipping").notNull().default(0), total: integer("total").notNull(),
  couponCode: text("coupon_code"), paymentMethod: text("payment_method").$type<"razorpay" | "cod">().notNull(),
  paymentStatus: text("payment_status").$type<PaymentStatus>().notNull().default("pending"), status: text("status").$type<OrderStatus>().notNull().default("pending_payment"),
  razorpayOrderId: text("razorpay_order_id"), razorpayPaymentId: text("razorpay_payment_id"), clientRef: text("client_ref"), refunded: integer("refunded").notNull().default(0), alert: text("alert"), whatsappOptIn: at("whatsapp_opt_in"), carrier: text("carrier"), trackingNumber: text("tracking_number"),
  stockReleased: boolean("stock_released").notNull().default(false), createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
export type PaymentStatus = "pending" | "paid" | "cod_due" | "failed" | "refund_due" | "refunded";
export type OrderStatus = "pending_payment" | "confirmed" | "packed" | "shipped" | "out_for_delivery" | "delivered" | "cancelled" | "returned";
export const orderItems = pgTable("order_items", {
  id: id(), orderId: uuid("order_id").notNull(), productId: uuid("product_id"), variantId: uuid("variant_id"), slug: text("slug").notNull(), name: text("name").notNull(),
  color: text("color").notNull(), size: text("size").notNull(), image: text("image"), price: integer("price").notNull(), qty: integer("qty").notNull(),
});
export const orderEvents = pgTable("order_events", { id: id(), orderId: uuid("order_id").notNull(), status: text("status").notNull(), note: text("note").notNull().default(""), createdAt: created() });
export const serviceRequests = pgTable("service_requests", {
  id: id(), orderId: uuid("order_id").notNull(), type: text("type").$type<"cancel" | "return">().notNull(), reason: text("reason").notNull(),
  status: text("status").$type<"open" | "approved" | "declined">().notNull().default("open"), createdAt: created(), resolvedAt: at("resolved_at"),
});
export type ReviewStatus = "pending" | "approved" | "rejected";
export const reviews = pgTable("reviews", {
  id: id(), productId: uuid("product_id"), productName: text("product_name"), userId: uuid("user_id"), guestName: text("guest_name"),
  orderId: uuid("order_id"), orderNumber: text("order_number"), guestContactHash: text("guest_contact_hash"),
  rating: integer("rating").notNull(), title: text("title").notNull().default(""), body: text("body").notNull(),
  verified: boolean("verified").notNull().default(false), hidden: boolean("hidden").notNull().default(false),
  status: text("status").$type<ReviewStatus>().notNull().default("pending"),
  moderatedBy: uuid("moderated_by"), moderatedAt: at("moderated_at"),
  createdAt: created(), updatedAt: at("updated_at").notNull().defaultNow(),
});
export const reviewAuditLogs = pgTable("review_audit_logs", {
  id: id(), reviewId: uuid("review_id"), productId: uuid("product_id"), orderNumber: text("order_number"),
  adminId: uuid("admin_id"), adminEmail: text("admin_email").notNull(),
  action: text("action").$type<"approved" | "rejected" | "deleted">().notNull(),
  previousStatus: text("previous_status"), newStatus: text("new_status"), createdAt: created(),
});
export const wishlistItems = pgTable("wishlist_items", { userId: uuid("user_id").notNull(), productId: uuid("product_id").notNull(), createdAt: created() }, (t) => [primaryKey({ columns: [t.userId, t.productId] })]);
export const newsletter = pgTable("newsletter", { email: text("email").primaryKey(), createdAt: created() });
export const contactMessages = pgTable("contact_messages", { id: id(), name: text("name").notNull(), email: text("email").notNull(), message: text("message").notNull(), createdAt: created() });
export const emailLog = pgTable("email_log", { id: id(), recipient: text("recipient").notNull(), subject: text("subject").notNull(), body: text("body").notNull(), status: text("status").notNull(), createdAt: created() });
export const paymentEvents = pgTable("payment_events", { id: text("id").primaryKey(), type: text("type").notNull(), createdAt: created() });
export const orderRefunds = pgTable("order_refunds", {
  id: text("id").primaryKey(), orderId: uuid("order_id").notNull(), paymentId: text("payment_id").notNull(),
  amount: integer("amount").notNull(), status: text("status").notNull(), arn: text("arn"), createdAt: created(),
});
export const rateLimits = pgTable("rate_limits", { key: text("key").primaryKey(), count: integer("count").notNull(), resetsAt: at("resets_at").notNull() });
export const invoiceCounters = pgTable("invoice_counters", { year: text("year").primaryKey(), last: integer("last").notNull() });
export const invoices = pgTable("invoices", {
  id: id(), orderId: uuid("order_id").notNull(), number: text("number").notNull(), data: jsonb("data").$type<import("../lib/invoice-pdf").InvoiceData>().notNull(),
  paymentRef: text("payment_ref"), paidAt: at("paid_at"), file: text("file"), receiptFile: text("receipt_file"), createdAt: created(),
});
export type Doc = "invoice" | "receipt";
export type NoteStatus = "queued" | "sending" | "accepted" | "sent" | "delivered" | "read" | "failed" | "skipped";
export const notifications = pgTable("notifications", {
  id: id(), invoiceId: uuid("invoice_id").notNull(), channel: text("channel").$type<"email" | "whatsapp">().notNull(), doc: text("doc").$type<Doc>().notNull(), auto: boolean("auto").notNull().default(true),
  status: text("status").$type<NoteStatus>().notNull().default("queued"), providerId: text("provider_id"), error: text("error"), tries: integer("tries").notNull().default(0),
  nextTry: at("next_try").notNull().defaultNow(), lockedUntil: at("locked_until"), createdAt: created(), sentAt: at("sent_at"), deliveredAt: at("delivered_at"), readAt: at("read_at"), failedAt: at("failed_at"),
});
export type LookSpot = { x: number; y: number; productId: string; colorId: string | null };
export const looks = pgTable("looks", {
  id: id(), src: text("src").notNull(), w: integer("w").notNull(), h: integer("h").notNull(), title: text("title").notNull().default(""), line: text("line").notNull().default(""), chapter: text("chapter").notNull().default(""), alt: text("alt").notNull().default(""),
  spots: jsonb("spots").$type<LookSpot[]>().notNull().default([]), position: integer("position").notNull().default(0), live: boolean("live").notNull().default(false), createdAt: created(),
});
