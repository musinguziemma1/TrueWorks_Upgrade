"use client";

import { useEffect, useState, useCallback } from "react";
import { Quote, BadgeCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Stars } from "@/components/product/stars";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { FadeIn } from "./fade-in";

interface TestimonialItem {
  quote: string;
  name: string;
  title: string;
  rating: number;
}

const slideVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir > 0 ? -60 : 60 }),
};

/**
 * Shows approved reviews that an admin has marked as featured. The section
 * stays hidden until at least one exists: no placeholder quotes.
 */
export default function Testimonials() {
  const reviews = useQuery(api.reviews.list, {});
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);

  const testimonials: TestimonialItem[] = (reviews ?? [])
    .filter((r) => r.status === "approved" && r.featured && r.title)
    .slice(0, 8)
    .map((r) => ({
      quote: r.content,
      name: r.customerName,
      title: r.title ?? "Customer",
      rating: r.rating,
    }));
  const count = testimonials.length;

  const go = useCallback((dir: number) => {
    if (count < 2) return;
    setDirection(dir);
    setIndex((prev) => (prev + dir + count) % count);
  }, [count]);

  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setInterval(() => go(1), 7000);
    return () => clearInterval(timer);
  }, [go, paused, count]);

  if (count === 0) return null;

  const current = index % count;
  const t = testimonials[current];

  return (
    <section className="bg-surface py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <FadeIn className="mx-auto mb-12 max-w-3xl">
          <h2 className="font-heading text-3xl font-semibold text-primary md:text-4xl">
            In our customers&apos; words
          </h2>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">
            Reviews from verified buyers, shown as they wrote them.
          </p>
        </FadeIn>

        <FadeIn delay={0.1} className="relative mx-auto max-w-3xl">
          <figure
            className="relative overflow-hidden rounded-2xl border border-border/70 bg-white shadow-card"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <div className="relative min-h-[300px] p-8 sm:p-12">
              <AnimatePresence mode="wait" custom={direction} initial={false}>
                <motion.div
                  key={current}
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className="flex h-full flex-col"
                >
                  <div className="flex items-center justify-between">
                    <Stars rating={t.rating} starClassName="h-4.5 w-4.5" />
                    <Quote className="h-9 w-9 text-accent/25" aria-hidden />
                  </div>

                  <blockquote className="mt-5 flex-1 font-heading text-lg leading-relaxed text-foreground/90 sm:text-xl">
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>

                  <figcaption className="mt-8 flex items-center gap-3.5 border-t border-border/60 pt-6">
                    <Avatar>
                      <AvatarFallback className="bg-primary font-heading text-sm font-semibold text-accent">
                        {t.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                        {t.name}
                        <BadgeCheck className="h-4 w-4 text-accent" aria-label="Verified buyer" />
                      </p>
                      <p className="text-xs text-muted">{t.title}</p>
                    </div>
                  </figcaption>
                </motion.div>
              </AnimatePresence>
            </div>
          </figure>

          {count > 1 && (
            <div className="mt-7 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {testimonials.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setDirection(i > current ? 1 : -1);
                      setIndex(i);
                    }}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      i === current ? "w-8 bg-accent" : "w-2 bg-border hover:bg-muted"
                    }`}
                    aria-label={`Go to review ${i + 1}`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => go(-1)}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-white text-primary shadow-sm transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-elevated"
                  aria-label="Previous review"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  onClick={() => go(1)}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-white text-primary shadow-sm transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-elevated"
                  aria-label="Next review"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}
        </FadeIn>
      </div>
    </section>
  );
}
