"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, Loader2, Scissors } from "lucide-react";
import { api } from "@convex/_generated/api";
import { convexClient } from "@/lib/convex";
import { catalogSectors } from "./catalog/sectors";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The free-sample coupon: tick a sector, write an email, send. On success a
 * "SENT" stamp lands on the coupon once.
 */
export default function FreeResource() {
  const reduce = useReducedMotion();
  const [sectorIdx, setSectorIdx] = useState(0);
  const sector = catalogSectors[sectorIdx];
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setStatus("error");
      setErrorMsg("That email address doesn't look right. Check it and try again.");
      return;
    }
    if (!convexClient) {
      setStatus("error");
      setErrorMsg("We can't reach our server right now. Please try again in a few minutes.");
      return;
    }
    setSending(true);
    try {
      await convexClient.mutation(api.subscribers.create, {
        email: email.trim(),
        source: `free-resource-${sector.free.source}`,
      });
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section id="free-template" aria-labelledby="coupon-heading" className="scroll-mt-24 py-16 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <div className="relative border-[2px] border-dashed border-ink bg-white">
          <span className="absolute -top-[13px] left-8 flex items-center bg-paper px-2 text-ink" aria-hidden>
            <Scissors className="h-5 w-5 -rotate-90" />
          </span>

          <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <form onSubmit={handleSubmit} noValidate className="relative p-6 sm:p-10">
              <h2 id="coupon-heading" className="cat-display text-[2.6rem] sm:text-[3.6rem]">
                Try one free before you buy
              </h2>
              <p className="mt-4 max-w-[50ch] leading-relaxed text-ink-soft">
                Pick your sector and we&apos;ll email you a working sample
                system. It&apos;s free to keep. We&apos;ll also send the
                occasional practical template or guide; unsubscribe any time.
              </p>

              <fieldset className="mt-8" disabled={status === "sent"}>
                <legend className="cat-label text-ink">Tick one</legend>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {catalogSectors.map((s, i) => {
                    const checked = i === sectorIdx;
                    return (
                      <label
                        key={s.code}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 border-[1.5px] px-3.5 py-3 transition-colors",
                          checked ? "border-ink bg-paper" : "border-ink/30 hover:border-ink",
                        )}
                      >
                        <input
                          type="radio"
                          name="sector"
                          value={s.code}
                          checked={checked}
                          onChange={() => setSectorIdx(i)}
                          className="peer sr-only"
                        />
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center border-[1.5px] border-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-signal"
                          aria-hidden
                        >
                          {checked && (
                            <svg viewBox="0 0 16 16" className="h-4 w-4">
                              <path d="M3 8.5 6.5 12 13 4" fill="none" stroke="currentColor" strokeWidth="2.2" />
                            </svg>
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink">{s.free.title}</span>
                          <span className="block text-[0.8rem] text-ink-soft">{s.sector}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="free-template-email" className="cat-label text-ink">
                    Send it to
                  </label>
                  <input
                    id="free-template-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@yourorganisation.org"
                    value={email}
                    disabled={status === "sent"}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (status === "error") setStatus("idle");
                    }}
                    aria-invalid={status === "error"}
                    aria-describedby={status === "error" ? "coupon-error" : undefined}
                    className={cn(
                      "mt-2 h-12 w-full border-0 border-b-2 bg-transparent px-0 text-[1.05rem] text-ink outline-none placeholder:text-ink-soft/70 focus:border-ultra",
                      status === "error" ? "border-signal-deep" : "border-ink",
                    )}
                  />
                </div>
                <button
                  type="submit"
                  disabled={sending || status === "sent"}
                  className="cat-btn-order inline-flex h-12 shrink-0 items-center justify-center gap-2 px-6 text-[0.95rem] font-semibold"
                >
                  {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {sending ? "Sending…" : "Send my free sample"}
                </button>
              </div>

              <div aria-live="polite" className="min-h-[1.5rem]">
                {status === "error" && (
                  <p id="coupon-error" className="mt-3 flex items-center gap-1.5 text-sm text-signal-deep">
                    <AlertCircle className="h-4 w-4" aria-hidden />
                    {errorMsg}
                  </p>
                )}
                {status === "sent" && (
                  <p className="mt-3 text-sm font-semibold text-ink">
                    Done. The {sector.free.title} is on its way to {email.trim()}. Check your spam folder if it isn&apos;t there in ten minutes.
                  </p>
                )}
              </div>

              <AnimatePresence>
                {status === "sent" && (
                  <motion.span
                    aria-hidden
                    initial={reduce ? false : { opacity: 0, scale: 1.8, rotate: -4 }}
                    animate={{ opacity: 1, scale: 1, rotate: -12 }}
                    transition={{ duration: 0.35, ease: [0.3, 1.4, 0.5, 1] }}
                    className="cat-display pointer-events-none absolute right-6 top-6 border-[3px] border-signal px-4 py-1.5 text-[2.2rem] text-signal sm:right-10 sm:top-10 sm:text-[2.8rem]"
                    style={{ mixBlendMode: "multiply" }}
                  >
                    Sent
                  </motion.span>
                )}
              </AnimatePresence>
            </form>

            {/* What's in the sample */}
            <div className="relative border-t-2 border-dashed border-ink lg:border-l-2 lg:border-t-0">
              <div className="h-full bg-ultra p-6 text-white sm:p-10">
                <div className="flex items-baseline justify-between border-b border-white/40 pb-3">
                  <span className="cat-label">What you&apos;ll get</span>
                  <span className="cat-label text-ultra-pale">Free · {sector.code}</span>
                </div>
                <p className="mt-6 text-[1.5rem] font-semibold leading-snug">{sector.free.title}</p>
                <p className="mt-2 max-w-[40ch] text-ultra-pale">{sector.free.blurb}</p>
                <p className="cat-label mt-6 text-ultra-pale">It tracks</p>
                <dl className="mt-2 border-t border-white/40">
                  {sector.specimen.map((row) => (
                    <div key={row.label} className="flex items-baseline gap-3 border-b border-white/25 py-2.5">
                      <dt className="font-semibold">{row.label}</dt>
                      <span className="cat-leader" style={{ borderColor: "rgb(255 255 255 / 0.3)" }} aria-hidden />
                      <dd className="text-ultra-pale">{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-[0.8rem] text-ultra-pale">Figures shown are sample data.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
