"use client";

import { X, Check } from "lucide-react";
import { FadeIn } from "./fade-in";

const rows = [
  {
    feature: "Time to your first useful report",
    diy: "A few weeks of evenings",
    us: "The same day",
  },
  {
    feature: "Formulas and validations",
    diy: "Break quietly when someone edits a cell",
    us: "Tested on real data before release",
  },
  {
    feature: "Charts and KPI dashboards",
    diy: "Rebuilt by hand every quarter",
    us: "Already built, update as you type",
  },
  {
    feature: "Documentation",
    diy: "Lives in one person's head",
    us: "Written guide + video walkthrough",
  },
  {
    feature: "Updates and fixes",
    diy: "Whenever someone has time",
    us: "Free updates for 12 months",
  },
  {
    feature: "Real cost",
    diy: "Staff hours nobody counts",
    us: "One payment, known up front",
  },
];

export default function Comparison() {
  return (
    <section className="bg-white py-20 lg:py-24">
      <div className="mx-auto max-w-5xl px-6 lg:px-8">
        <FadeIn className="mb-12 max-w-2xl">
          <h2 className="font-heading text-3xl font-semibold text-primary md:text-4xl">
            Why not just build it yourself?
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            You can, and plenty of capable people do. Here&apos;s what it
            usually ends up costing compared with starting from one of ours.
          </p>
        </FadeIn>

        <FadeIn>
          <div className="overflow-x-auto rounded-2xl border border-border/70 bg-white shadow-card">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <caption className="sr-only">
                Comparison of building spreadsheets yourself versus buying a TrueWorks system
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="border-b border-border bg-surface p-4">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col" className="border-b border-l border-border bg-surface p-4 text-sm font-semibold text-muted-foreground">
                    Building it yourself
                  </th>
                  <th scope="col" className="border-b border-l border-border bg-accent/10 p-4 text-sm font-semibold text-primary">
                    Starting from TrueWorks
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.feature} className="border-b border-border last:border-b-0">
                    <th scope="row" className="bg-surface px-4 py-4 text-sm font-semibold text-foreground sm:px-5">
                      {row.feature}
                    </th>
                    <td className="border-l border-border px-4 py-4 text-sm text-muted-foreground">
                      <span className="flex items-start gap-2.5">
                        <X className="mt-0.5 h-4 w-4 shrink-0 text-red-500/80" aria-hidden />
                        {row.diy}
                      </span>
                    </td>
                    <td className="border-l border-border bg-accent/[0.04] px-4 py-4 text-sm font-medium text-foreground">
                      <span className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                        {row.us}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
