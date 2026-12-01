"use client";

import { Download, BadgeCheck, ShieldCheck, RefreshCw, MessageCircle } from "lucide-react";
import NavyBackground from "./navy-background";
import { FadeIn } from "./fade-in";
import { Scribble } from "./scribble";

const promises = [
  {
    icon: Download,
    title: "Yours the moment you pay",
    description:
      "As soon as payment clears, the file is in your account and your inbox. No shipping, no waiting, no subscription to cancel later.",
  },
  {
    icon: BadgeCheck,
    title: "Made by people who do the work",
    description:
      "Our templates are put together by finance and operations professionals and tested on real numbers before they go in the store.",
  },
  {
    icon: ShieldCheck,
    title: "Pay the way you already do",
    description:
      "MTN MoMo, Airtel Money, Visa or Mastercard, all through Pesapal's secure checkout. We never see your card details.",
  },
  {
    icon: RefreshCw,
    title: "Four days to change your mind",
    description:
      "If a file isn't what you needed, request a return from your order within 4 days and we'll fix it or refund you.",
  },
];

export default function WhyTrueWorks() {
  return (
    <section className="relative overflow-hidden py-20 lg:py-24">
      <NavyBackground />

      <div className="relative mx-auto max-w-7xl px-6 lg:px-8">
        <FadeIn className="mb-12 grid gap-6 lg:grid-cols-2 lg:items-end">
          <h2 className="font-heading text-3xl font-semibold leading-tight text-white md:text-4xl">
            What you can <Scribble>count on</Scribble>
          </h2>
          <p className="max-w-lg text-base leading-relaxed text-white/75 lg:justify-self-end">
            Every file we sell carries our name, so here&apos;s what we
            promise each customer, in plain words.
          </p>
        </FadeIn>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {promises.map((item, i) => (
            <FadeIn key={item.title} delay={i * 0.08}>
              <div className="group relative h-full rounded-2xl border border-white/10 bg-white/[0.04] p-7 transition-colors duration-300 hover:border-accent/40 hover:bg-white/[0.07]">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent/15 text-accent-light transition-transform duration-300 group-hover:-rotate-6">
                  <item.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 font-heading text-lg font-semibold text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-white/65">
                  {item.description}
                </p>
              </div>
            </FadeIn>
          ))}
        </div>

        <FadeIn delay={0.3} className="mt-12">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/20 p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent-light">
                <MessageCircle className="h-5 w-5" />
              </span>
              <div>
                <p className="font-heading text-base font-semibold text-white">
                  Not sure which one fits?
                </p>
                <p className="mt-0.5 text-sm text-white/65">
                  Tell us how your team works. We&apos;ll book a 15-minute call
                  and point you to the right system, or tell you honestly if we
                  don&apos;t have it yet.
                </p>
              </div>
            </div>
            <a
              href="/contact"
              className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-primary-dark transition-colors hover:bg-accent-light"
            >
              Talk to us
              <span className="transition-transform group-hover:translate-x-0.5">→</span>
            </a>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
