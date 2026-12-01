"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Stars } from "@/components/product/stars";
import { SectionHead } from "./catalog/kit";
import { cn } from "@/lib/utils";

interface Letter {
  quote: string;
  name: string;
  headline: string;
  rating: number;
  verified: boolean;
}

/**
 * Letters from customers: approved reviews an admin has marked as featured,
 * shown as they were written. Hidden until at least one exists.
 */
export default function Testimonials() {
  const reviews = useQuery(api.reviews.list, {});
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);

  const letters: Letter[] = (reviews ?? [])
    .filter((r) => r.status === "approved" && r.featured && r.title)
    .slice(0, 8)
    .map((r) => ({
      quote: r.content,
      name: r.customerName,
      headline: r.title ?? "",
      rating: r.rating,
      verified: r.verified === true,
    }));
  const count = letters.length;

  const go = useCallback(
    (dir: number) => {
      if (count < 2) return;
      setDirection(dir);
      setIndex((prev) => (prev + dir + count) % count);
    },
    [count],
  );

  useEffect(() => {
    if (paused || reduce || count < 2) return;
    const timer = setInterval(() => go(1), 9000);
    return () => clearInterval(timer);
  }, [go, paused, reduce, count]);

  if (count === 0) return null;

  const current = index % count;
  const t = letters[current];

  return (
    <section aria-labelledby="letters-heading" className="bg-paper-deep py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="letters-heading"
          title="Letters from customers"
          note="Reviews from people who bought from us, printed as they wrote them."
        />

        <div
          className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          <figure className="relative min-h-[300px] overflow-hidden border-[1.5px] border-ink bg-white p-7 sm:p-10">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.div
                key={current}
                initial={reduce ? false : { opacity: 0, x: direction * 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: direction * -30 }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              >
                <Stars
                  rating={t.rating}
                  starClassName="h-4 w-4"
                  className="[&_.fill-accent]:fill-ultra [&_.text-accent]:text-ultra"
                />
                {t.headline && <p className="mt-4 text-[1.3rem] font-bold text-ink">{t.headline}</p>}
                <blockquote className="mt-3 max-w-[62ch] text-[1.2rem] leading-relaxed text-ink sm:text-[1.4rem]">
                  &ldquo;{t.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-8 border-t border-ink/25 pt-4">
                  <span className="font-semibold text-ink">{t.name}</span>
                  {t.verified && <span className="text-ink-soft"> · Verified buyer</span>}
                </figcaption>
              </motion.div>
            </AnimatePresence>
          </figure>

          {count > 1 && (
            <div className="flex flex-col justify-between gap-6">
              <ol className="border-t-[3px] border-ink">
                {letters.map((l, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => {
                        setDirection(i > current ? 1 : -1);
                        setIndex(i);
                      }}
                      aria-pressed={i === current}
                      className={cn(
                        "w-full truncate border-b border-ink/25 px-3 py-2.5 text-left text-[0.9rem] transition-colors",
                        i === current ? "bg-ink font-semibold text-paper" : "text-ink-soft hover:bg-paper hover:text-ink",
                      )}
                    >
                      {l.name}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => go(-1)}
                  className="cat-btn-line flex h-11 w-11 items-center justify-center"
                  aria-label="Previous letter"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  className="cat-btn-line flex h-11 w-11 items-center justify-center"
                  aria-label="Next letter"
                >
                  <ArrowRight className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
