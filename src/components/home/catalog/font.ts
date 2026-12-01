import { Archivo } from "next/font/google";

/**
 * Archivo with its width axis: the condensed cuts set catalogue numbers and
 * headings, the normal width sets body copy. One family, two voices.
 */
export const archivo = Archivo({
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-archivo",
});
