import { SectionHead } from "./catalog/kit";

const rows = [
  { feature: "Time to your first useful report", diy: "A few weeks of evenings", us: "The same day" },
  { feature: "Formulas and validations", diy: "Break quietly when someone edits a cell", us: "Tested on real data before release" },
  { feature: "Charts and KPI dashboards", diy: "Rebuilt by hand every quarter", us: "Already built, update as you type" },
  { feature: "Documentation", diy: "Lives in one person's head", us: "Written guide + video walkthrough" },
  { feature: "Updates and fixes", diy: "Whenever someone has time", us: "Free updates for 12 months" },
  { feature: "Real cost", diy: "Staff hours nobody counts", us: "One payment, known up front" },
];

/** A specification comparison, set as the catalogue would print it. */
export default function Comparison() {
  return (
    <section aria-labelledby="compare-heading" className="py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <SectionHead
          id="compare-heading"
          title="Why not build it yourself?"
          note="You can, and plenty of capable people do. Here's what it usually costs compared with starting from one of ours."
        />

        {/* Phones: each specification as a stacked block */}
        <dl className="mt-10 border-t-[3px] border-ink md:hidden">
          {rows.map((row) => (
            <div key={row.feature} className="border-b border-ink/25 py-4">
              <dt className="font-semibold text-ink">{row.feature}</dt>
              <dd className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.95rem]">
                <span className="cat-label pt-0.5 text-ink-soft">In-house</span>
                <span className="text-ink-soft">{row.diy}</span>
                <span className="cat-label pt-0.5 text-ultra">TrueWorks</span>
                <span className="font-semibold text-ultra-deep">{row.us}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 hidden md:block">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">
              Building a spreadsheet system yourself compared with ordering a TrueWorks system
            </caption>
            <thead>
              <tr className="border-b-[3px] border-ink">
                <th scope="col" className="w-[30%] py-3 pr-4">
                  <span className="sr-only">Specification</span>
                </th>
                <th scope="col" className="cat-label w-[35%] px-4 py-3 text-ink-soft">
                  Built in-house
                </th>
                <th scope="col" className="cat-label w-[35%] bg-ultra px-4 py-3 text-white">
                  Ordered from TrueWorks
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.feature} className="border-b border-ink/25">
                  <th scope="row" className="py-4 pr-4 text-[1rem] font-semibold text-ink">
                    {row.feature}
                  </th>
                  <td className="px-4 py-4 text-ink-soft">{row.diy}</td>
                  <td className="bg-ultra/[0.07] px-4 py-4 font-semibold text-ultra-deep">{row.us}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
