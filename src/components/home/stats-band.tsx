const figures = [
  { end: 1200, suffix: "+", label: "Organisations served" },
  { end: 8400, suffix: "+", label: "Templates downloaded" },
  { end: 30, suffix: "+", label: "Countries reached" },
  { end: 99, suffix: "%", label: "Customer satisfaction" },
];

const readers = [
  "Founders doing their own books",
  "Finance & operations leads",
  "Programme officers",
  "Clinic managers",
  "School bursars",
  "Church treasurers",
];

/**
 * The catalogue's figures, printed as a ruled tally on an ultramarine band,
 * with the people who actually order from it named alongside.
 */
export default function StatsBand() {
  return (
    <section aria-labelledby="figures-heading" className="bg-ultra text-white">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16 lg:px-10 lg:py-16">
        <div>
          <h2 id="figures-heading" className="cat-display text-[2.5rem] sm:text-[3.5rem]">
            Who orders from this catalogue
          </h2>
          <p className="mt-4 max-w-[44ch] leading-relaxed text-ultra-pale">
            Mostly the person who keeps the numbers: the one who gets asked for
            the report on Friday afternoon. If that&apos;s you, you&apos;re in
            the right place.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {readers.map((r) => (
              <li key={r} className="border border-white/45 px-3 py-1.5 text-[0.85rem] text-white">
                {r}
              </li>
            ))}
          </ul>
        </div>

        <dl className="self-end border-t-[3px] border-white">
          {figures.map((f) => (
            <div key={f.label} className="flex items-baseline gap-3 border-b border-white/30 py-3.5">
              <dt className="text-[1rem] text-ultra-pale sm:text-[1.1rem]">{f.label}</dt>
              <span className="cat-leader" style={{ borderColor: "rgb(255 255 255 / 0.35)" }} aria-hidden />
              <dd className="cat-display text-[2.4rem] leading-none sm:text-[3rem]">
                {f.end.toLocaleString("en-US")}
                {f.suffix}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
