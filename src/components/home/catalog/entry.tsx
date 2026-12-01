"use client";

import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useFormatPrice } from "@/lib/use-format-price";
import type { StoreProduct } from "@/components/product/product-card";
import { catNo, useAddToOrder } from "./kit";
import { cn } from "@/lib/utils";

/** Some descriptions open by repeating the product name; drop that echo. */
function blurb(product: StoreProduct) {
  const text = product.shortDescription?.trim() ?? "";
  return text.toLowerCase().startsWith(product.name.toLowerCase())
    ? text.slice(product.name.length).replace(/^[\s:.,-]+/, "")
    : text;
}

function categoryLabel(category: string) {
  return category.replace(/ Systems?$/, "");
}

function Thumb({
  product,
  className,
  sizes,
  fit = "cover",
}: {
  product: StoreProduct;
  className?: string;
  sizes: string;
  fit?: "cover" | "contain";
}) {
  return (
    <Link
      href={`/store/${product.slug}`}
      className={cn("relative block overflow-hidden border border-ink/20 bg-white", className)}
      tabIndex={-1}
      aria-hidden
    >
      {product.thumbnail ? (
        <Image
          src={product.thumbnail}
          alt=""
          fill
          sizes={sizes}
          className={cn(
            fit === "contain" ? "object-contain" : "object-cover object-top",
            "transition-transform duration-500 ease-out group-hover:scale-[1.03]",
          )}
        />
      ) : (
        <span className="cat-plate-grid absolute inset-0" />
      )}
    </Link>
  );
}

function PriceAndOrder({ product, size = "md" }: { product: StoreProduct; size?: "md" | "lg" }) {
  const formatPrice = useFormatPrice();
  const addToOrder = useAddToOrder();
  const price = product.salePrice ?? product.price;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className={cn("font-bold text-ink", size === "lg" ? "text-3xl" : "text-xl")}>
        {formatPrice(price)}
        {product.salePrice ? (
          <span className="ml-2 text-sm font-normal text-ink-soft line-through">{formatPrice(product.price)}</span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={() => addToOrder(product)}
        className={cn(
          "cat-btn-order inline-flex items-center gap-1.5 font-semibold",
          size === "lg" ? "px-5 py-3 text-sm" : "px-3.5 py-2 text-[0.85rem]",
        )}
        aria-label={`Add ${product.name} to your order`}
      >
        <Plus className="h-4 w-4" aria-hidden />
        Add to order
      </button>
    </div>
  );
}

/**
 * The lead entry: one system given plate scale and a full specification,
 * the way a trade catalogue features one part per spread.
 */
export function LeadEntry({ product, index }: { product: StoreProduct; index: number }) {
  const spec: [string, string][] = [
    ["Category", categoryLabel(product.category)],
    ["Format", product.fileType || "Excel"],
    ...(product.version ? ([["Version", product.version]] as [string, string][]) : []),
    ...(product.reviewCount > 0
      ? ([["Rating", `${product.rating.toFixed(1)} / 5 from ${product.reviewCount}`]] as [string, string][])
      : []),
  ];
  return (
    <article className="group flex flex-col border-b border-r border-ink/25 p-5 sm:p-7 sm:col-span-2 lg:col-span-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="cat-display text-[2.6rem] text-ultra sm:text-[3.6rem]">{catNo(product.sku, index)}</span>
        {product.salePrice ? <span className="cat-label text-signal-deep">Reduced</span> : null}
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
        <Thumb product={product} fit="contain" className="aspect-[16/10] self-start" sizes="(min-width: 1024px) 760px, 100vw" />
        <div className="flex flex-col">
          <h3 className="text-[1.6rem] font-bold leading-tight text-ink">
            <Link href={`/store/${product.slug}`} className="hover:underline">
              {product.name}
            </Link>
          </h3>
          <p className="mt-3 leading-relaxed text-ink-soft">{blurb(product)}</p>
          <dl className="mt-5 border-t-[1.5px] border-ink">
            {spec.map(([k, v]) => (
              <div key={k} className="flex items-baseline gap-2 border-b border-ink/20 py-2 text-[0.9rem]">
                <dt className="text-ink-soft">{k}</dt>
                <span className="cat-leader" aria-hidden />
                <dd className="text-right font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto pt-6">
            <PriceAndOrder product={product} size="lg" />
          </div>
        </div>
      </div>
    </article>
  );
}

/** A compact catalogue entry: a row on phones, a ruled cell from tablet up. */
export function CatalogEntry({ product, index }: { product: StoreProduct; index: number }) {
  const spec = [product.fileType, categoryLabel(product.category)].filter(Boolean).join(" · ");
  return (
    <article className="group grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 border-b border-r border-ink/25 p-4 sm:flex sm:flex-col sm:p-5">
      <Thumb
        product={product}
        className="row-span-3 aspect-square sm:order-2 sm:mt-3 sm:aspect-[16/9]"
        sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 88px"
      />
      <span className="cat-display text-[1.3rem] text-ultra sm:order-1 sm:text-[1.5rem]">{catNo(product.sku, index)}</span>
      <h3 className="text-[1rem] font-semibold leading-snug text-ink sm:order-3 sm:mt-3 sm:text-[1.1rem]">
        <Link href={`/store/${product.slug}`} className="hover:underline">
          {product.name}
        </Link>
      </h3>
      <p className="hidden text-[0.9rem] leading-relaxed text-ink-soft sm:order-4 sm:mt-1.5 sm:line-clamp-2">
        {blurb(product)}
      </p>
      {spec && <p className="cat-label mt-1 text-ink-soft sm:order-5 sm:mt-3">{spec}</p>}
      <div className="col-span-2 mt-3 sm:order-6 sm:mt-auto sm:pt-4">
        <PriceAndOrder product={product} />
      </div>
    </article>
  );
}

/** Ruled grid that hosts entries; the outer rules close the last row/column. */
export function EntryGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 border-l border-t border-ink/25 sm:grid-cols-2 lg:grid-cols-3">
      {children}
    </div>
  );
}
