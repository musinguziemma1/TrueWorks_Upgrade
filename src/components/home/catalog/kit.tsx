"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/layout/cart-context";
import { useAnalytics } from "@/lib/use-analytics";
import type { Id } from "@convex/_generated/dataModel";
import type { StoreProduct } from "@/components/product/product-card";

/**
 * Catalogue section head: a heavy rule, the heading in the condensed voice,
 * and an optional note set against the right margin.
 */
export function SectionHead({
  title,
  note,
  tone = "paper",
  className,
  id,
  children,
}: {
  title: React.ReactNode;
  note?: React.ReactNode;
  tone?: "paper" | "ultra";
  className?: string;
  id?: string;
  children?: React.ReactNode;
}) {
  const onUltra = tone === "ultra";
  return (
    <header
      className={cn(
        "grid gap-4 border-t-[3px] pt-5 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-end md:gap-10",
        onUltra ? "border-white" : "border-ink",
        className,
      )}
    >
      <h2
        id={id}
        className={cn(
          "cat-display text-[2.75rem] sm:text-6xl lg:text-[4.5rem]",
          onUltra ? "text-white" : "text-ink",
        )}
      >
        {title}
      </h2>
      {(note || children) && (
        <div
          className={cn(
            "max-w-[40ch] text-[0.95rem] leading-relaxed md:justify-self-end",
            onUltra ? "text-ultra-pale" : "text-ink-soft",
          )}
        >
          {note}
          {children}
        </div>
      )}
    </header>
  );
}

/** Adds a product to the cart the same way product cards do. */
export function useAddToOrder() {
  const { addItem } = useCart();
  const { track } = useAnalytics();
  return useCallback(
    (product: Pick<StoreProduct, "_id" | "name" | "price" | "salePrice" | "thumbnail" | "slug" | "category">) => {
      const price = product.salePrice ?? product.price;
      addItem({
        id: product._id,
        name: product.name,
        price,
        image: product.thumbnail || "",
        slug: product.slug,
      });
      track("add_to_cart", {
        productId: product._id as Id<"products">,
        productName: product.name,
        category: product.category,
        value: price,
      });
      toast.success("Added to your order", { description: product.name });
    },
    [addItem, track],
  );
}

/** A catalogue number in the condensed voice. Falls back to a stable code. */
export function catNo(sku: string | undefined, fallbackIndex: number) {
  const clean = (sku ?? "").trim().toUpperCase();
  return clean || `TW-${String(200 + fallbackIndex).padStart(3, "0")}`;
}
