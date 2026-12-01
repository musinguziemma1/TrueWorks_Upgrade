"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import type { StoreProduct } from "@/components/product/product-card";
import { SectionHead } from "./catalog/kit";
import { CatalogEntry, EntryGrid, LeadEntry } from "./catalog/entry";
import { cn } from "@/lib/utils";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section aria-labelledby="stock-heading" className="py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="stock-heading"
          title="In stock now"
          note="Our featured systems, tested on real numbers before release. Each one ships with a written guide and a video walkthrough."
        />
        {children}
      </div>
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-10 border-[1.5px] border-dashed border-ink/50 px-6 py-10 text-center">
      {children}
    </div>
  );
}

export default function FeaturedProducts() {
  if (!convexClient) {
    return (
      <Shell>
        <Notice>
          <p className="font-semibold">The catalogue can&apos;t load right now.</p>
          <p className="mt-1 text-sm text-ink-soft">
            Check your connection, or go straight to{" "}
            <Link href="/store" className="font-semibold text-ink underline">
              the store
            </Link>
            .
          </p>
        </Notice>
      </Shell>
    );
  }
  return <FeaturedProductsInner />;
}

function FeaturedProductsInner() {
  const products = useQuery(api.products.list, {
    status: "published",
    featured: true,
    productType: "template",
    limit: 100,
  });
  const rawFeatured = products?.items;
  const allFeatured = useMemo(() => (rawFeatured ?? []) as StoreProduct[], [rawFeatured]);
  const [activeIndustry, setActiveIndustry] = useState("All");
  const industries = useMemo(
    () => ["All", ...Array.from(new Set(allFeatured.map((p) => p.category).filter(Boolean)))],
    [allFeatured],
  );
  const featured = allFeatured
    .filter((p) => activeIndustry === "All" || p.category === activeIndustry)
    .slice(0, 7);

  return (
    <Shell>
      {products === undefined ? (
        <div className="mt-10 grid gap-px sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading systems">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[420px] animate-pulse bg-paper-deep" />
          ))}
        </div>
      ) : (
        <>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
            <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
              <div role="group" aria-label="Filter by sector" className="flex min-w-max border-b-[3px] border-ink">
                {industries.map((industry) => {
                  const count =
                    industry === "All"
                      ? allFeatured.length
                      : allFeatured.filter((p) => p.category === industry).length;
                  const active = activeIndustry === industry;
                  return (
                    <button
                      key={industry}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveIndustry(industry)}
                      className={cn(
                        "flex items-baseline gap-2 px-4 py-2.5 text-[0.9rem] font-semibold transition-colors",
                        active ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper-deep hover:text-ink",
                      )}
                    >
                      {industry.replace(/ Systems?$/, "")}
                      <span className={cn("text-[0.75rem] font-normal", active ? "text-paper/70" : "text-ink-soft")}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Link
              href="/store"
              className="inline-flex items-center gap-2 text-sm font-semibold text-ink underline"
            >
              The whole catalogue
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          {featured.length > 0 ? (
            <div className="mt-6">
              <EntryGrid>
                {featured.map((product, i) =>
                  i === 0 ? (
                    <LeadEntry key={product._id} product={product} index={i} />
                  ) : (
                    <CatalogEntry key={product._id} product={product} index={i} />
                  ),
                )}
              </EntryGrid>
            </div>
          ) : (
            <Notice>
              <p className="font-semibold">Nothing featured in this sector yet.</p>
              <p className="mt-1 text-sm text-ink-soft">
                Try another sector, or{" "}
                <Link href="/store" className="font-semibold text-ink underline">
                  browse the whole store
                </Link>
                .
              </p>
            </Notice>
          )}
        </>
      )}
    </Shell>
  );
}
