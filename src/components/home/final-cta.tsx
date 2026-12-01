"use client";

import Link from "next/link";
import { ArrowRight, ShieldCheck, Download, RefreshCw, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import NavyBackground from "./navy-background";
import { FadeIn } from "./fade-in";
import { Scribble } from "./scribble";

const assurances = [
  { icon: ShieldCheck, label: "Secure checkout via Pesapal" },
  { icon: Download, label: "Download straight after payment" },
  { icon: RefreshCw, label: "4-day returns" },
  { icon: MessageCircle, label: "Answered by a person, not a bot" },
];

export default function FinalCTA() {
  return (
    <section className="relative overflow-hidden py-20 lg:py-28">
      <NavyBackground intensity="rich" />

      <FadeIn className="relative mx-auto max-w-4xl px-6 text-center lg:px-8">
        <h2 className="font-heading text-3xl font-semibold leading-tight text-white sm:text-4xl lg:text-5xl">
          Stop rebuilding the same spreadsheet{" "}
          <Scribble>every quarter</Scribble>
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
          Pick a system, pay with mobile money or card, and have it open on
          your desk this afternoon. If you&apos;re not sure which one you
          need, message us first.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
          <Link href="/store">
            <Button
              size="lg"
              className="h-auto gradient-gold px-8 py-4 text-sm font-semibold text-primary-dark shadow-lg shadow-accent/25 transition-all hover:shadow-xl hover:shadow-accent/30 hover:brightness-105"
            >
              Browse the templates
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-auto items-center gap-2 rounded-md border border-white/25 px-8 py-4 text-sm font-semibold text-white transition-colors hover:border-accent/50 hover:bg-white/10"
          >
            Ask us a question
            <MessageCircle className="h-4 w-4" />
          </Link>
        </div>

        <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-white/60">
          {assurances.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <item.icon className="h-4 w-4 text-accent" />
              {item.label}
            </li>
          ))}
        </ul>
      </FadeIn>
    </section>
  );
}
