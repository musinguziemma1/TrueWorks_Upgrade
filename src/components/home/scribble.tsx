"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Wraps a few words in a hand-drawn marker underline that draws itself the
 * first time it scrolls into view. Use sparingly: one per heading at most.
 */
export function Scribble({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <span className="relative inline-block whitespace-nowrap">
      {children}
      <svg
        viewBox="0 0 200 14"
        preserveAspectRatio="none"
        className={cn("pointer-events-none absolute -bottom-2.5 left-[-2%] h-3.5 w-[104%] text-accent", className)}
        aria-hidden
      >
        <motion.path
          d="M3 9.5c22-4.6 47-6.2 74-5.1 18 .7 31 3.4 52 3.2 22-.2 41-2.7 68-3.9"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          initial={{ pathLength: reduceMotion ? 1 : 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.9, delay: 0.35, ease: [0.65, 0, 0.35, 1] }}
        />
      </svg>
    </span>
  );
}
