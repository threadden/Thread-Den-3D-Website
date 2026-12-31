import type { Metadata } from "next";
import { Wordmark } from "@/components/brand/logo";
import { FeedbackForm } from "@/components/reviews/feedback-form";
import { getProducts } from "@/lib/catalog";
import { STORE } from "@/lib/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Customer Reviews",
  description: "Thank you for choosing Thread Den. Share your experience and help us serve you better.",
  alternates: { canonical: "/reviews" },
};

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string }>;
}) {
  const [{ product }, all] = await Promise.all([searchParams, getProducts()]);
  const options = all.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    image: p.colors[0]?.imageFront ?? p.images[0]?.url ?? null,
  }));

  return (
    <div className="pb-24 pt-20 md:pt-24">
      <section className="on-dark bg-black text-chalk">
        <div className="wrap py-14 text-center md:py-20">
          <div className="mx-auto flex justify-center text-chalk">
            <Wordmark className="h-5 w-auto md:h-6" />
          </div>
          <div className="mx-auto mt-6 h-px w-14 bg-[#c5a059]" aria-hidden="true" />
          <h1 className="display mt-6 text-4xl sm:text-5xl md:text-6xl">
            YOUR EXPERIENCE MATTERS
          </h1>
          <p className="mx-auto mt-5 max-w-[48ch] text-base text-chalk/80 sm:text-lg">
            Thank you for choosing Thread Den. Share your experience and help us serve you better.
          </p>
          <p className="mt-6 text-sm tracking-[0.08em] text-[#c5a059]">
            <a
              href={STORE.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="link hover:text-chalk"
            >
              {`@${STORE.instagramName}`}
            </a>
          </p>
        </div>
      </section>

      <section className="wrap mt-10 md:mt-14">
        <div className="mx-auto max-w-[46rem]">
          <FeedbackForm products={options} initialSlug={product} />
          <p className="mt-8 text-center text-sm text-smoke">
            Need help with an order instead?{" "}
            <a href="/contact" className="link text-ink">Contact us</a>{" "}
            or tag{" "}
            <a
              href={STORE.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="link text-ink"
            >
              {`@${STORE.instagramName}`}
            </a>.
          </p>
        </div>
      </section>
    </div>
  );
}
