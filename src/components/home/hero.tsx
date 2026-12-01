"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowDown } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import { useFormatPrice } from "@/lib/use-format-price";
import type { StoreProduct } from "@/components/product/product-card";
import { catalogSectors, type CatalogSector } from "./catalog/sectors";
import { ExplodedPlate } from "./catalog/exploded-plate";
import { catNo, useAddToOrder } from "./catalog/kit";
import { cn } from "@/lib/utils";

const AUTOPLAY_MS = 8000;
const ease = [0.16, 1, 0.3, 1] as const;

export default function Hero() {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const reduce = useReducedMotion();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchX = useRef<number | null>(null);
  const count = catalogSectors.length;
  const sector = catalogSectors[index];

  const go = useCallback(
    (next: number, focus = false) => {
      const i = (next + count) % count;
      setIndex(i);
      if (focus) tabRefs.current[i]?.focus();
    },
    [count],
  );

  useEffect(() => {
    if (held || reduce) return;
    const t = window.setTimeout(() => go(index + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [index, held, reduce, go]);

  const onTabKey = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: count - 1,
    };
    if (e.key in keys) {
      e.preventDefault();
      go(keys[e.key], true);
    }
  };

  return (
    <section
      className="relative border-b-[3px] border-ink"
      aria-roledescription="carousel"
      aria-label="The TrueWorks catalogue, by sector"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        {/* Running head, as printed across the top of every catalogue page */}
        <div className="flex items-center justify-between gap-4 border-b border-ink/25 py-3 text-ink-soft">
          <span className="cat-label">TrueWorks Ventures · Catalogue of business systems</span>
          <span className="cat-label hidden sm:inline">Excel &amp; Google Sheets</span>
          <span className="cat-label">
            Page {index + 1} of {count}
          </span>
        </div>

        <div className="grid gap-8 py-8 lg:grid-cols-[190px_minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-10 lg:py-10">
          {/* Sector index tabs: these drive the slider */}
          <div
            role="tablist"
            aria-label="Choose a sector"
            aria-orientation="vertical"
            onKeyDown={onTabKey}
            className="-mx-5 flex gap-px overflow-x-auto px-5 sm:mx-0 sm:px-0 lg:flex-col lg:gap-0 lg:overflow-visible lg:border-b lg:border-ink/25"
          >
            {catalogSectors.map((s, i) => {
              const active = i === index;
              return (
                <button
                  key={s.code}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  role="tab"
                  id={`hero-tab-${s.code}`}
                  aria-selected={active}
                  aria-controls="hero-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => go(i)}
                  className={cn(
                    "group relative flex min-w-[9.5rem] shrink-0 flex-col items-start gap-1 overflow-hidden px-4 py-3 text-left transition-colors lg:min-w-0 lg:border-t lg:border-ink/25 lg:py-4",
                    active ? "bg-ultra text-white" : "bg-paper-deep text-ink hover:bg-ultra-pale lg:bg-transparent",
                  )}
                >
                  <span className="cat-display text-[1.75rem] leading-none">{s.code}</span>
                  <span className={cn("text-[0.82rem] leading-snug", active ? "text-ultra-pale" : "text-ink-soft")}>
                    {s.sector}
                  </span>
                  {active && !reduce && (
                    <motion.span
                      key={`${s.code}-${held ? "held" : "run"}`}
                      aria-hidden
                      className="absolute bottom-0 left-0 h-[3px] bg-white"
                      initial={{ width: "0%" }}
                      animate={{ width: held ? "0%" : "100%" }}
                      transition={{ duration: held ? 0 : AUTOPLAY_MS / 1000, ease: "linear" }}
                    />
                  )}
                </button>
              );
            })}
            <p className="hidden pt-4 text-[0.8rem] leading-relaxed text-ink-soft lg:block">
              Four of the sectors we build for. The full catalogue covers{" "}
              <Link href="/store" className="font-semibold text-ink underline">
                every one
              </Link>
              .
            </p>
          </div>

          {/* The catalogue page itself */}
          <div
            id="hero-panel"
            role="tabpanel"
            aria-roledescription="slide"
            aria-labelledby={`hero-tab-${sector.code}`}
            className="flex min-w-0 flex-col"
            onTouchStart={(e) => {
              touchX.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = e.changedTouches[0].clientX - touchX.current;
              if (Math.abs(dx) > 48) go(index + (dx < 0 ? 1 : -1));
              touchX.current = null;
            }}
          >
            <h1 className="max-w-[26ch] text-[1.35rem] font-semibold leading-snug text-ink sm:text-[1.6rem]">
              Ready-made business systems for Excel and Google Sheets. Pay once, and
              you&apos;re working in it the same day.
            </h1>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={sector.code}
                initial={reduce ? false : { opacity: 0, x: 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: -20 }}
                transition={{ duration: 0.45, ease }}
                className="mt-7 flex flex-col border-t-[3px] border-ink pt-5"
              >
                <p className="cat-label text-ink-soft">Cat. No.</p>
                <p className="cat-display text-[4.5rem] text-ultra sm:text-[6rem]" aria-hidden>
                  {sector.code}
                </p>
                <h2 className="cat-display mt-3 text-[2.4rem] sm:text-[3.25rem]">{sector.system}</h2>
                <p className="mt-4 max-w-[46ch] text-[1.05rem] leading-relaxed text-ink-soft">
                  {sector.line}
                </p>

                <div className="pt-8">
                  {convexClient ? <InStock sector={sector} /> : <BrowseSector sector={sector} />}
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="/store"
                className="cat-btn-line inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold"
              >
                Browse the full catalogue
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a
                href="#free-template"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink underline"
              >
                Or take a free sample first
                <ArrowDown className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>
          </div>

          {/* Fig. 1: the plate */}
          <figure className="cat-plate-grid relative flex min-w-0 flex-col self-stretch p-5 text-white sm:p-7">
            <div className="flex items-baseline justify-between gap-4 border-b border-white/40 pb-3">
              <span className="cat-label text-white">Fig. 1 · Exploded view</span>
              <span className="cat-label text-ultra-pale">{sector.code}</span>
            </div>
            <div className="flex flex-1 items-center py-4">
              <ExplodedPlate sector={sector} slideKey={sector.code} />
            </div>
            <dl className="grid gap-x-8 border-t border-white/40 pt-4 sm:grid-cols-2">
              {sector.specimen.map((row) => (
                <div key={row.label} className="flex items-baseline gap-2 py-1.5 text-[0.9rem]">
                  <dt className="text-ultra-pale">{row.label}</dt>
                  <span className="cat-leader" style={{ borderColor: "rgb(255 255 255 / 0.35)" }} aria-hidden />
                  <dd className="font-bold text-white">{row.value}</dd>
                </div>
              ))}
            </dl>
            <figcaption className="mt-3 text-[0.78rem] text-ultra-pale">
              {sector.system}, as it ships. Figures shown are sample data.
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

function BrowseSector({ sector }: { sector: CatalogSector }) {
  return (
    <Link
      href={`/store?q=${encodeURIComponent(sector.query)}`}
      className="cat-btn-line inline-flex items-center gap-2 px-6 py-3.5 text-[0.95rem] font-semibold"
    >
      See {sector.sector.toLowerCase()} systems
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}

/** The order coupon: a real system from this sector, with its real price. */
function InStock({ sector }: { sector: CatalogSector }) {
  const formatPrice = useFormatPrice();
  const addToOrder = useAddToOrder();
  const result = useQuery(api.products.list, {
    status: "published",
    category: sector.category,
    productType: "template",
    limit: 1,
  });
  const product = result?.items?.[0] as StoreProduct | undefined;

  if (result === undefined) {
    return <div className="h-[92px] max-w-xl animate-pulse bg-paper-deep" aria-hidden />;
  }
  if (!product) return <BrowseSector sector={sector} />;

  const price = product.salePrice ?? product.price;
  return (
    <div className="relative max-w-xl border-[1.5px] border-dashed border-ink/60 bg-white/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
          <p className="cat-label text-ink-soft">In stock · {catNo(product.sku, 0)}</p>
          <Link
            href={`/store/${product.slug}`}
            className="mt-1 line-clamp-2 text-base font-semibold text-ink hover:underline"
          >
            {product.name}
          </Link>
        </div>
        <p className="text-2xl font-bold text-ink">
          {formatPrice(price)}
          {product.salePrice ? (
            <span className="ml-2 align-middle text-sm font-normal text-ink-soft line-through">
              {formatPrice(product.price)}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          onClick={() => addToOrder(product)}
          className="cat-btn-order inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold"
        >
          Add to order
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
