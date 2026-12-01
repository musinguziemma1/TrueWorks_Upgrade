import Link from "next/link";
import { SectionHead } from "./catalog/kit";

const terms = [
  {
    clause: "Delivery",
    title: "Yours the moment you pay",
    body: "As soon as payment clears, the file is in your account and your inbox. No shipping, no waiting, no subscription to cancel later.",
  },
  {
    clause: "Quality",
    title: "Made by people who do the work",
    body: "Our systems are put together by finance and operations professionals and tested on real numbers before they go in the store.",
  },
  {
    clause: "Payment",
    title: "Pay the way you already do",
    body: "MTN MoMo, Airtel Money, Visa or Mastercard, all through Pesapal's secure checkout. We never see your card details.",
  },
  {
    clause: "Returns",
    title: "Four days to change your mind",
    body: "If a file isn't what you needed, request a return from your order within 4 days and we'll fix it or refund you.",
  },
  {
    clause: "Updates",
    title: "Twelve months of fixes, free",
    body: "If we improve or correct a system you bought, the new version is yours at no cost for a year.",
  },
  {
    clause: "Support",
    title: "Answered by a person",
    body: "Questions before or after you buy go to the team that built the file, not a bot.",
  },
];

/** Terms of trade, set like the conditions page of a trade catalogue. */
export default function WhyTrueWorks() {
  return (
    <section aria-labelledby="terms-heading" className="bg-ultra py-16 text-white lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="terms-heading"
          tone="ultra"
          title="Terms of trade"
          note={
            <>
              Every file carries our name, so this is what we promise on each
              order, in plain words. The full version is in our{" "}
              <Link href="/terms" className="font-semibold text-white underline">
                terms
              </Link>
              .
            </>
          }
        />

        <dl className="mt-10 grid gap-x-14 md:grid-cols-2">
          {terms.map((t) => (
            <div key={t.clause} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-5 border-b border-white/30 py-6 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
              <dt className="cat-display pt-0.5 text-[1.5rem] text-ultra-pale">{t.clause}</dt>
              <dd>
                <p className="text-[1.15rem] font-semibold">{t.title}</p>
                <p className="mt-1.5 max-w-[48ch] leading-relaxed text-ultra-pale">{t.body}</p>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
