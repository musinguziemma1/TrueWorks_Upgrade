import Link from "next/link";
import { ArrowRight } from "lucide-react";

const assurances = [
  "Secure checkout via Pesapal",
  "Download straight after payment",
  "4-day returns",
  "Answered by a person, not a bot",
];

/** The back cover: one last, plain invitation to order. */
export default function FinalCTA() {
  return (
    <section aria-labelledby="back-heading" className="bg-ink text-paper">
      <div className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-10 lg:py-24">
        <div className="grid gap-10 border-t-[3px] border-paper pt-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] lg:gap-16">
          <h2 id="back-heading" className="cat-display text-[3rem] sm:text-[4.5rem] lg:text-[5.5rem]">
            Stop rebuilding the same spreadsheet every quarter
          </h2>
          <div className="flex flex-col justify-end">
            <p className="max-w-[42ch] text-[1.05rem] leading-relaxed text-paper/80">
              Pick a system, pay with mobile money or card, and have it open on
              your desk this afternoon. Not sure which one you need? Ask us
              first.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/store"
                className="inline-flex items-center gap-2 bg-paper px-6 py-3.5 font-semibold text-ink transition-colors hover:bg-ultra-pale"
              >
                Open the catalogue
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 border-[1.5px] border-paper px-6 py-3.5 font-semibold text-paper transition-colors hover:bg-paper hover:text-ink"
              >
                Ask us a question
              </Link>
            </div>
          </div>
        </div>

        <ul className="mt-14 grid gap-px border-t border-paper/25 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {assurances.map((a) => (
            <li key={a} className="cat-label py-1.5 text-paper/75">
              {a}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
