// U+2028 / U+2029 are line terminators in JavaScript source, so they are built
// from char codes rather than written literally in a regex.
const LINE_SEPARATOR = new RegExp(String.fromCharCode(0x2028), "g");
const PARAGRAPH_SEPARATOR = new RegExp(String.fromCharCode(0x2029), "g");

/**
 * Serialize structured data for an inline `<script type="application/ld+json">`.
 *
 * `JSON.stringify` alone is NOT safe inside a script element: a value such as a
 * product name containing `</script><script>…` would close the tag and run as
 * code. Escaping `<`, `>` and `&` as Unicode escapes keeps the JSON identical
 * for parsers while making it impossible to break out of the element. U+2028 /
 * U+2029 are escaped too, as they are line terminators in older JS engines.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(LINE_SEPARATOR, "\\u2028")
    .replace(PARAGRAPH_SEPARATOR, "\\u2029");
}
