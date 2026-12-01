import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

// The quote is taken from the About page; keep both in sync if either changes.
export default function FounderNote() {
  return (
    <section aria-labelledby="maker-heading" className="border-y-[3px] border-ink bg-paper-deep">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-16 sm:px-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20 lg:px-10 lg:py-24">
        <figure className="mx-auto w-full max-w-sm md:mx-0">
          <div className="relative aspect-[4/5] overflow-hidden border-[1.5px] border-ink bg-paper-deep">
            <Image
              src="/images/founder-gerald-muwonge.jpg"
              alt="Gerald Muwonge, founder of TrueWorks Ventures"
              fill
              sizes="(min-width: 768px) 384px, 90vw"
              className="object-cover grayscale-[15%]"
            />
          </div>
          <figcaption className="mt-3 flex items-baseline justify-between gap-4 text-[0.85rem] text-ink-soft">
            <span>Fig. 3 · Gerald Muwonge, founder</span>
            <span>Kampala, since 2018</span>
          </figcaption>
        </figure>

        <div className="flex flex-col justify-center">
          <h2 id="maker-heading" className="cat-display text-[2.6rem] sm:text-[3.6rem]">
            A note from the people who make these
          </h2>
          <div className="mt-6 max-w-[60ch] space-y-4 text-[1.05rem] leading-relaxed text-ink-soft">
            <p>
              TrueWorks started in Kampala with a handful of business document
              templates for local firms. Today we make Excel systems for
              hospitals, schools, NGOs, churches and small businesses in more
              than thirty countries, and every one comes from the same idea:
              the people running these places shouldn&apos;t have to build
              their own tools from a blank sheet.
            </p>
          </div>

          <blockquote className="mt-8 border-t-[1.5px] border-ink pt-5">
            <p className="cat-display text-[1.9rem] text-ultra sm:text-[2.4rem]" style={{ textTransform: "none", lineHeight: 1.04 }}>
              &ldquo;Better systems make better organizations. That&apos;s the whole game.&rdquo;
            </p>
            <footer className="mt-3 text-[0.9rem] text-ink-soft">
              <span className="font-semibold text-ink">Gerald Muwonge</span> · Founder &amp; CEO
            </footer>
          </blockquote>

          <Link
            href="/about"
            className="mt-8 inline-flex items-center gap-2 self-start text-sm font-semibold text-ink underline"
          >
            Read how we got here
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
