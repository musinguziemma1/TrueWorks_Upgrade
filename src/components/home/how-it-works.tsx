"use client";

import { SectionHead } from "./catalog/kit";

const steps = [
  {
    n: "1",
    title: "Find your system",
    body: "Filter by sector, role or job. Every listing says in plain English what the file does and who it's for, with a preview before you pay.",
    fill: "Search or browse the catalogue",
  },
  {
    n: "2",
    title: "Pay once",
    body: "Mobile Money, Airtel Money, Visa or Mastercard through Pesapal. No subscription. The file and its licence are yours.",
    fill: "Checkout takes about two minutes",
  },
  {
    n: "3",
    title: "Use it today",
    body: "Download straight away, open it in Excel or Google Sheets, follow the quick-start guide and put your own numbers in.",
    fill: "Most people are working in it the same afternoon",
  },
];

/**
 * "How to order", printed the way mail-order catalogues explained it: a
 * numbered form with a line to fill in for each step.
 */
export default function HowItWorks() {
  return (
    <section aria-labelledby="order-heading" className="py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="order-heading"
          title="How to order"
          note="Three steps, usually one afternoon. If you get stuck at any of them, a person answers."
        />

        <ol className="mt-10 grid border-[1.5px] border-ink md:grid-cols-3">
          {steps.map((step, i) => (
            <li
              key={step.n}
              className={`relative flex flex-col p-6 sm:p-8 ${i > 0 ? "border-t-[1.5px] border-ink md:border-l-[1.5px] md:border-t-0" : ""}`}
            >
              <span className="cat-display flex h-14 w-14 items-center justify-center border-[1.5px] border-ink text-[2rem]" aria-hidden>
                {step.n}
              </span>
              <h3 className="mt-5 text-[1.35rem] font-bold text-ink">{step.title}</h3>
              <p className="mt-2 max-w-[38ch] leading-relaxed text-ink-soft">{step.body}</p>
              <p className="mt-auto pt-8">
                <span className="block border-b border-ink/60 pb-1 text-[0.95rem] text-ink-soft">
                  {step.fill}
                </span>
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
