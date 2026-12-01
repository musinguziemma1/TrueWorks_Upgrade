"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Plus } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import { useFormatPrice } from "@/lib/use-format-price";
import type { StoreProduct } from "@/components/product/product-card";
import { SectionHead, catNo, useAddToOrder } from "./catalog/kit";
import { cn } from "@/lib/utils";

const ROTATION_MS = 15_000;

export default function BooksShowcase() {
  if (!convexClient) return null;
  return <BooksShowcaseInner />;
}

function BooksShowcaseInner() {
  const formatPrice = useFormatPrice();
  const addToOrder = useAddToOrder();
  const reduce = useReducedMotion();
  const products = useQuery(api.products.list, {
    status: "published",
    productType: "book",
    limit: 8,
  });
  const books = (products?.items ?? []) as StoreProduct[];
  const [activeIndex, setActiveIndex] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (books.length < 2 || held || reduce) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % books.length);
    }, ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [books.length, held, reduce]);

  if (products === undefined || books.length === 0) return null;

  const selectedIndex = activeIndex % books.length;
  const book = books[selectedIndex] ?? books[0];
  const price = book.salePrice ?? book.price;
  const facts = [
    book.bookAuthor ? ["Author", book.bookAuthor] : null,
    book.bookPageCount ? ["Pages", String(book.bookPageCount)] : null,
    book.bookEdition ? ["Edition", book.bookEdition] : null,
    book.bookLanguage ? ["Language", book.bookLanguage] : null,
    ["Format", book.fileType || "Digital"],
  ].filter(Boolean) as [string, string][];

  return (
    <section
      aria-labelledby="books-heading"
      className="py-16 lg:py-24"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="books-heading"
          title="The reading shelf"
          note="Short, practical books for founders, managers and finance people. Read them on any device."
        />

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
          {/* The book itself, on a plate */}
          <figure className="flex flex-col bg-ultra p-6 text-white sm:p-8">
            <div className="flex items-baseline justify-between border-b border-white/40 pb-3">
              <span className="cat-label">Fig. 2 · Cover</span>
              <span className="cat-label text-ultra-pale">
                {selectedIndex + 1} of {books.length}
              </span>
            </div>
            <div className="flex flex-1 items-center justify-center py-10">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={book._id}
                  initial={reduce ? false : { opacity: 0, rotateY: -18, x: 24 }}
                  animate={{ opacity: 1, rotateY: 0, x: 0 }}
                  exit={reduce ? undefined : { opacity: 0, x: -16 }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformPerspective: 900 }}
                  className="relative h-[340px] w-[236px] bg-white shadow-[0_30px_50px_-20px_rgb(0_0_0_/0.55)] sm:h-[420px] sm:w-[292px]"
                >
                  {book.thumbnail ? (
                    <Image
                      src={book.thumbnail}
                      alt={`Cover of ${book.name}`}
                      fill
                      sizes="(max-width: 640px) 236px, 292px"
                      className="object-contain"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center p-6 text-center font-semibold text-ink">
                      {book.name}
                    </span>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
            <figcaption className="border-t border-white/40 pt-4">
              <p className="text-[1.35rem] font-semibold leading-snug">{book.name}</p>
              <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
                {facts.map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-2 py-1 text-[0.9rem]">
                    <dt className="text-ultra-pale">{k}</dt>
                    <span className="cat-leader" style={{ borderColor: "rgb(255 255 255 / 0.35)" }} aria-hidden />
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </figcaption>
          </figure>

          {/* The shelf list */}
          <div className="flex flex-col">
            <ul className="border-t-[3px] border-ink">
              {books.map((b, i) => {
                const active = i === selectedIndex;
                return (
                  <li key={b._id}>
                    <button
                      type="button"
                      onClick={() => setActiveIndex(i)}
                      aria-pressed={active}
                      className={cn(
                        "grid w-full grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)_auto] items-baseline gap-4 border-b border-ink/25 px-3 py-4 text-left transition-colors",
                        active ? "bg-ink text-paper" : "hover:bg-paper-deep",
                      )}
                    >
                      <span className={cn("cat-display whitespace-nowrap text-[1.2rem]", active ? "text-ultra-pale" : "text-ultra")}>
                        {catNo(b.sku, 300 + i)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{b.name}</span>
                        <span className={cn("block truncate text-[0.85rem]", active ? "text-paper/75" : "text-ink-soft")}>
                          {b.bookAuthor ? `by ${b.bookAuthor}` : "TrueWorks Books"}
                        </span>
                      </span>
                      <span className="font-semibold">{formatPrice(b.salePrice ?? b.price)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3 pt-8">
              <p className="text-2xl font-bold">
                {formatPrice(price)}
                {book.salePrice ? (
                  <span className="ml-2 text-sm font-normal text-ink-soft line-through">{formatPrice(book.price)}</span>
                ) : null}
              </p>
              <button
                type="button"
                onClick={() => addToOrder(book)}
                className="cat-btn-order inline-flex items-center gap-1.5 px-5 py-3 text-sm font-semibold"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add this book to order
              </button>
              <Link href={`/store/${book.slug}`} className="text-sm font-semibold text-ink underline">
                Read the details
              </Link>
              <Link
                href="/store?type=book"
                className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-ink underline"
              >
                All books
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
