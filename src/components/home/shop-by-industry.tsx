"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import { SectionHead } from "./catalog/kit";

/**
 * The catalogue's index: every category in alphabetical order with its code
 * and the number of systems in it, set like the index at the back of a book.
 */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section aria-labelledby="index-heading" className="bg-paper-deep py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="index-heading"
          title="Index by sector"
          note="Each category is built around how that kind of organisation actually works, not a generic spreadsheet with the labels changed."
        />
        {children}
      </div>
    </section>
  );
}

export default function ShopByIndustry() {
  if (!convexClient) {
    return (
      <Shell>
        <p className="mt-8 text-ink-soft">
          The index can&apos;t load right now.{" "}
          <Link href="/store" className="font-semibold text-ink underline">
            Open the store
          </Link>{" "}
          instead.
        </p>
      </Shell>
    );
  }
  return <ShopByIndustryInner />;
}

function ShopByIndustryInner() {
  const categories = useQuery(api.categories.list, {});

  if (categories === undefined) {
    return (
      <Shell>
        <div className="mt-10 grid gap-x-12 md:grid-cols-2" aria-busy="true" aria-label="Loading sectors">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="my-3 h-8 animate-pulse bg-paper" />
          ))}
        </div>
      </Shell>
    );
  }

  const sorted = categories.filter((c) => c.productCount > 0).sort((a, b) => a.name.localeCompare(b.name));
  if (sorted.length === 0) return null;

  return (
    <Shell>
      <ol className="mt-10 grid gap-x-14 md:grid-cols-2">
        {sorted.map((cat, i) => {
          const letter = cat.name.charAt(0).toUpperCase();
          const newLetter = i === 0 || sorted[i - 1].name.charAt(0).toUpperCase() !== letter;
          return (
            <li key={cat._id} className="break-inside-avoid">
              <Link
                href={`/store?category=${encodeURIComponent(cat.name)}`}
                className="group grid grid-cols-[2.25rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-ink/20 py-3.5 transition-colors hover:bg-paper"
              >
                <span className="cat-display text-[1.6rem] text-ultra" aria-hidden>
                  {newLetter ? letter : ""}
                </span>
                <span className="min-w-0">
                  <span className="flex items-baseline gap-3">
                    <span className="text-[1.05rem] font-semibold text-ink group-hover:underline">{cat.name}</span>
                    <span className="cat-leader" aria-hidden />
                    <span className="shrink-0 text-[0.9rem] text-ink-soft">
                      {cat.productCount} system{cat.productCount === 1 ? "" : "s"}
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-ink-soft transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink"
                      aria-hidden
                    />
                  </span>
                  {cat.description && cat.description.trim().toLowerCase() !== cat.name.trim().toLowerCase() && (
                    <span className="mt-1 block max-w-[52ch] text-[0.88rem] leading-relaxed text-ink-soft">
                      {cat.description}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}
