"use client";
import { Check, Search, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { STORE } from "@/lib/config";
import { send } from "@/lib/store";
import { Area, Field, Working } from "../ui/form";

export type ReviewProductOption = {
  id: string;
  slug: string;
  name: string;
  category: string;
  image: string | null;
};

const RATING_LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function FeedbackForm({
  products,
  initialSlug,
}: {
  products: ReviewProductOption[];
  initialSlug?: string;
}) {
  const initialProduct = products.find((p) => p.slug === initialSlug)?.id ?? "";
  const [name, setName] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [contact, setContact] = useState("");
  const [productId, setProductId] = useState(initialProduct);
  const [query, setQuery] = useState("");
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
  }, [products, query]);

  const selectedProduct = products.find((p) => p.id === productId);

  function resetForAnother() {
    setProductId("");
    setRating(0);
    setTitle("");
    setBody("");
    setState({});
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) return setState({ error: "Enter your name." });
    if (!orderNumber.trim()) return setState({ error: "Enter your order number." });
    if (!contact.trim()) return setState({ error: "Enter the email address or phone number used for your order." });
    if (!productId) return setState({ error: "Select the product you purchased." });
    if (rating < 1 || rating > 5) return setState({ error: "Choose a star rating from 1 to 5." });
    if (body.trim().length < 10) return setState({ error: "Write at least a sentence (10+ characters)." });

    setState({ busy: true });
    try {
      await send("/api/reviews", {
        name: name.trim(),
        orderNumber: orderNumber.trim().toUpperCase(),
        contact: contact.trim(),
        productId,
        rating,
        title: title.trim(),
        body: body.trim(),
        website,
      });
      setState({ done: true });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setState({ error: err instanceof Error ? err.message : "Could not submit your review. Please try again." });
    }
  }

  if (state.done) {
    return (
      <div className="border border-ink bg-paper p-6 text-center sm:p-10">
        <div className="mx-auto flex size-14 items-center justify-center bg-black text-[#c5a059]">
          <Check size={28} strokeWidth={2} />
        </div>
        <h2 className="title mt-6 text-2xl sm:text-4xl">THANK YOU FOR YOUR FEEDBACK!</h2>
        <p className="mx-auto mt-4 max-w-[46ch] text-base text-smoke sm:text-lg">
          Your review has been submitted successfully and is awaiting approval.
        </p>
        {selectedProduct && (
          <p className="mt-3 text-sm font-medium text-ink">
            Product: {selectedProduct.name} · {rating} of 5 stars
          </p>
        )}
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/shop" className="btn">Return to shopping</Link>
          <button type="button" className="btn btn-line" onClick={resetForAnother}>
            Review another item
          </button>
        </div>
        <p className="mt-8 border-t border-line pt-6 text-sm text-smoke">
          Follow us on Instagram:{" "}
          <a href={STORE.instagram} target="_blank" rel="noopener noreferrer" className="link font-medium text-ink">
            {`@${STORE.instagramName}`}
          </a>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8 border border-line bg-paper p-5 sm:p-8 md:p-10">
      {/* Honeypot field hidden from real visitors */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="review-website">Leave blank</label>
        <input
          id="review-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      {/* Step 1: Order Verification */}
      <fieldset className="space-y-5">
        <legend className="flex w-full items-center gap-3 border-b border-ink pb-2.5 text-sm font-semibold uppercase tracking-[0.14em]">
          <span className="inline-block size-2 bg-[#c5a059]" aria-hidden="true" />
          1. Verify your purchase
        </legend>
        <p className="text-sm text-smoke">
          No account needed. Enter your order number and the email or mobile number you used at checkout so we can verify your purchase. Your contact details are never shown publicly.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Your name"
            name="name"
            autoComplete="name"
            maxLength={80}
            required
            placeholder="First name or full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field
            label="Order number"
            name="orderNumber"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={32}
            required
            placeholder="e.g. TD-2026-AB12"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
          />
        </div>
        <Field
          label="Email address or phone number"
          name="contact"
          autoComplete="email"
          maxLength={200}
          required
          placeholder="Used when placing your order"
          hint="Matches the email or 10-digit mobile number on your order confirmation."
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />
      </fieldset>

      {/* Step 2: Product Selector */}
      <fieldset className="space-y-4">
        <legend className="flex w-full items-center gap-3 border-b border-ink pb-2.5 text-sm font-semibold uppercase tracking-[0.14em]">
          <span className="inline-block size-2 bg-[#c5a059]" aria-hidden="true" />
          2. Select the product you purchased
        </legend>

        {products.length > 6 && (
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-smoke" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name..."
              aria-label="Search products"
              className="field pl-10"
            />
          </div>
        )}

        {products.length === 0 ? (
          <p className="border border-line bg-wall/40 p-4 text-sm text-smoke">No products are currently available to review.</p>
        ) : filtered.length === 0 ? (
          <p className="border border-line bg-wall/40 p-4 text-sm text-smoke">No products match &ldquo;{query}&rdquo;.</p>
        ) : (
          <div className="grid max-h-[26rem] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3" role="radiogroup" aria-label="Purchased product">
            {filtered.map((p) => {
              const chosen = productId === p.id;
              return (
                <label
                  key={p.id}
                  className={`group relative flex cursor-pointer flex-col border transition-colors ${
                    chosen ? "border-[#b8944f] bg-wall ring-1 ring-[#b8944f]" : "border-line bg-chalk hover:border-ink"
                  }`}
                >
                  <input
                    type="radio"
                    name="productId"
                    value={p.id}
                    checked={chosen}
                    onChange={() => setProductId(p.id)}
                    className="sr-only"
                  />
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-wall">
                    {p.image ? (
                      <Image
                        src={p.image}
                        alt={p.name}
                        fill
                        sizes="(max-width: 640px) 45vw, 180px"
                        className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-smoke">Thread Den</div>
                    )}
                    {chosen && (
                      <span className="absolute right-2 top-2 flex size-7 items-center justify-center bg-black text-[#c5a059]" aria-hidden="true">
                        <Check size={16} strokeWidth={2.5} />
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <span className="block text-sm font-medium leading-snug text-ink">{p.name}</span>
                  </div>
                </label>
              );
            })}
          </div>
        )}
        {selectedProduct && (
          <p className="text-sm font-medium text-ink">
            Selected: <span className="underline decoration-[#b8944f] underline-offset-4">{selectedProduct.name}</span>
          </p>
        )}
      </fieldset>

      {/* Step 3: Rating & Feedback */}
      <fieldset className="space-y-5">
        <legend className="flex w-full items-center gap-3 border-b border-ink pb-2.5 text-sm font-semibold uppercase tracking-[0.14em]">
          <span className="inline-block size-2 bg-[#c5a059]" aria-hidden="true" />
          3. Share your review
        </legend>

        <div>
          <p className="mb-2 text-sm font-medium">
            Star rating{rating ? <span className="ml-2 text-smoke">— {rating}/5 ({RATING_LABELS[rating]})</span> : null}
          </p>
          <div className="-ml-1.5 flex items-center gap-0.5" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((i) => {
              const active = i <= rating;
              return (
                <label
                  key={i}
                  className="grid size-11 cursor-pointer place-items-center transition-transform active:scale-95 has-[:focus-visible]:outline-2"
                >
                  <input
                    type="radio"
                    name="rating"
                    value={i}
                    checked={rating === i}
                    onChange={() => setRating(i)}
                    aria-label={`${i} out of 5 stars`}
                    className="sr-only"
                  />
                  <Star
                    size={28}
                    strokeWidth={1.4}
                    className={active ? "text-[#b8944f]" : "text-ink/50 hover:text-ink"}
                    fill={active ? "#c5a059" : "none"}
                  />
                </label>
              );
            })}
          </div>
        </div>

        <Field
          label="Review title (optional)"
          name="title"
          maxLength={100}
          placeholder="Sum up your experience"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Area
          label="Your feedback"
          name="body"
          minLength={10}
          maxLength={2000}
          required
          placeholder="Tell us about the fabric, fit, print quality, and delivery."
          hint="Minimum 10 characters. Reviews appear on the product page after admin approval."
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </fieldset>

      {state.error && (
        <p role="alert" className="border-l-2 border-alert bg-wall/60 px-4 py-3 text-sm font-medium text-alert">
          {state.error}
        </p>
      )}

      <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <button type="submit" className="btn w-full sm:w-auto" disabled={state.busy}>
          {state.busy ? <Working>Submitting</Working> : "Submit review"}
        </button>
        <p className="text-xs text-smoke">
          Every review is checked by our team before it goes live.
        </p>
      </div>
    </form>
  );
}
