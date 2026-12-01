import Image from "next/image";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { FadeIn } from "./fade-in";
import { Scribble } from "./scribble";

// Quotes are taken from the About page; keep both in sync if either changes.
export default function FounderNote() {
  return (
    <section className="relative overflow-hidden bg-surface py-20 lg:py-24">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20 lg:px-8">
        <FadeIn className="relative mx-auto w-full max-w-sm">
          {/* A pinned print rather than a perfect rounded card */}
          <div className="relative -rotate-2 rounded-sm bg-white p-3 pb-12 shadow-[0_18px_40px_-18px_rgba(11,37,69,0.45)] transition-transform duration-500 hover:rotate-0">
            <span
              className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rotate-3 bg-accent/30 backdrop-blur-[1px]"
              aria-hidden
            />
            <div className="relative aspect-[4/5] overflow-hidden bg-primary/10">
              <Image
                src="/images/founder-gerald-muwonge.jpg"
                alt="Gerald Muwonge, founder of TrueWorks Ventures"
                fill
                sizes="(min-width: 768px) 360px, 90vw"
                className="object-cover"
              />
            </div>
            <p className="absolute bottom-3.5 left-0 right-0 text-center text-sm italic text-muted-foreground">
              Gerald, Kampala
            </p>
          </div>
        </FadeIn>

        <FadeIn delay={0.1}>
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-dark">
            <MapPin className="h-4 w-4" />
            Kampala, since 2018
          </p>
          <h2 className="mt-3 font-heading text-3xl font-semibold leading-tight text-primary md:text-4xl">
            A small team, building the tools we{" "}
            <Scribble>wished we had</Scribble>
          </h2>
          <div className="mt-6 space-y-4 text-base leading-relaxed text-muted-foreground">
            <p>
              TrueWorks started in Kampala with a handful of business document
              templates for local firms. Today we make Excel systems for
              hospitals, schools, NGOs, churches and small businesses, and
              every one of them comes from the same idea: the people running
              these places shouldn&apos;t have to build their own tools from
              a blank sheet.
            </p>
          </div>

          <figure className="mt-8 border-l-4 border-accent pl-5">
            <blockquote className="font-heading text-xl leading-snug text-primary sm:text-2xl">
              &ldquo;Better systems make better organizations. That&apos;s the
              whole game.&rdquo;
            </blockquote>
            <figcaption className="mt-3 text-sm text-muted-foreground">
              <span className="font-semibold text-primary">Gerald Muwonge</span>
              {" "}· Founder &amp; CEO
            </figcaption>
          </figure>

          <Link
            href="/about"
            className="group mt-8 inline-flex items-center gap-2 text-sm font-semibold text-primary underline decoration-accent decoration-2 underline-offset-4 transition-colors hover:text-accent-dark"
          >
            Read how we got here
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </FadeIn>
      </div>
    </section>
  );
}
