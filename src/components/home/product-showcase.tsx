"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import { useFormatPrice } from "@/lib/use-format-price";
import type { StoreProduct } from "@/components/product/product-card";
import { SectionHead, catNo, useAddToOrder } from "./catalog/kit";

/**
 * Most ordered: the bestsellers as a ranked price list. Rank is real
 * information here (sorted by total sales), so the numbers stay.
 */
export default function ProductShowcase() {
  if (!convexClient) return null;
  return <ProductShowcaseInner />;
}

function ProductShowcaseInner() {
  const formatPrice = useFormatPrice();
  const addToOrder = useAddToOrder();
  const products = useQuery(api.products.list, { status: "published" });
  const items = ([...(products?.items ?? [])] as StoreProduct[])
    .sort((a, b) => (b.totalSales ?? 0) - (a.totalSales ?? 0))
    .slice(0, 8);

  if (products === undefined || items.length === 0) return null;

  return (
    <section aria-labelledby="most-heading" className="py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="most-heading"
          title="Most ordered"
          note="What other teams buy most, ranked by orders. Open any one to see a preview of the file before you pay."
        />

        <ol className="mt-10 border-t-[3px] border-ink">
          {items.map((p, i) => {
            const price = p.salePrice ?? p.price;
            return (
              <li
                key={p._id}
                className="group grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-ink/25 py-3 sm:grid-cols-[3rem_4.5rem_7rem_minmax(0,1fr)_auto_auto] sm:gap-x-6"
              >
                <span className="cat-display text-[2rem] text-ink" aria-label={`Rank ${i + 1}`}>
                  {i + 1}
                </span>
                <span className="relative hidden h-12 w-[4.5rem] overflow-hidden border border-ink/20 bg-white sm:block" aria-hidden>
                  {p.thumbnail ? (
                    <Image src={p.thumbnail} alt="" fill sizes="72px" className="object-cover" />
                  ) : (
                    <span className="cat-plate-grid absolute inset-0" />
                  )}
                </span>
                <span className="cat-display hidden text-[1.3rem] text-ultra sm:block">{catNo(p.sku, i)}</span>
                <span className="min-w-0">
                  <Link href={`/store/${p.slug}`} className="line-clamp-2 font-semibold text-ink hover:underline">
                    {p.name}
                  </Link>
                  <span className="block text-[0.85rem] text-ink-soft">
                    {(p.productType === "book"
                      ? ["Book", p.bookAuthor ? `by ${p.bookAuthor}` : null, p.fileType]
                      : [p.category.replace(/ Systems?$/, ""), p.fileType]
                    )
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="text-right font-bold text-ink">{formatPrice(price)}</span>
                <button
                  type="button"
                  onClick={() => addToOrder(p)}
                  className="col-start-3 row-start-2 mt-2 cat-btn-order inline-flex items-center justify-center gap-1 px-3 py-1.5 text-[0.8rem] font-semibold sm:col-start-auto sm:row-start-auto sm:mt-0"
                  aria-label={`Add ${p.name} to your order`}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  Add
                </button>
              </li>
            );
          })}
        </ol>

        <Link
          href="/store"
          className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-ink underline"
        >
          See every system in the store
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
