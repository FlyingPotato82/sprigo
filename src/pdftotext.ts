// PDF reference material (#226, step 3): the pick path's pure guards and the one `unpdf` call.
// Extracted text is learner-supplied like a paste, so it goes back through `trimReference`/`referenceData`
// (rehearsal.ts) before it reaches a prompt: nothing here is trusted. Only the extraction runs lazily, so this
// module stays importable in a node test and the PDF.js bundle never loads on app startup.
import { REFERENCE_INPUT_MAX } from "./rehearsal.ts";

/** A PDF past this size is refused before PDF.js sees it; a paste is the way through. */
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
/** Extracted text is kept to the same ceiling the textarea enforces, so the box never holds more than its maxLength;
 *  the brief then trims it to REFERENCE_MAX anyway. */
export const PDF_TEXT_MAX = REFERENCE_INPUT_MAX;

/** What the guard reads: a `File` fits. */
export type PdfFile = { name: string; size: number; type?: string; arrayBuffer(): Promise<ArrayBuffer> };

/** "" when the file is worth parsing, otherwise the message to show in place of parsing it. */
export function pdfPickError(file: { name: string; size: number; type?: string }, max = PDF_MAX_BYTES): string {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return "Choose a PDF file. Or paste the text.";
  if (!file.size) return "That PDF is empty. Paste the text instead.";
  if (file.size > max) return `That PDF is larger than ${Math.round(max / 1024 / 1024)} MB. Paste the text instead.`;
  return "";
}

/** Older WKWebView builds lack the global `Iterator` the bundled PDF.js needs; the picker is hidden there. */
export const pdfExtractionSupported = () => typeof (globalThis as { Iterator?: unknown }).Iterator === "function";

/** A thrown PDF.js error as one sentence a learner can act on. */
export function pdfError(e: unknown): string {
  const name = e && typeof e === "object" ? (e as { name?: string }).name : "";
  if (name === "PasswordException") return "That PDF is password-protected. Paste the text instead.";
  return "Could not read that PDF. Paste the text instead.";
}

/** The text the box can hold: maxLength counts UTF-16 units, so cutting by code point could still overflow it. */
export function capPdfText(text: string, max = PDF_TEXT_MAX): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut; // never end on half a surrogate pair
}

/** The file's text, or a thrown `Error` whose message says what to do instead (the pick path shows it as is). */
export async function extractPdfText(file: PdfFile): Promise<string> {
  const bad = pdfPickError(file);
  if (bad) throw new Error(bad);
  if (!pdfExtractionSupported()) throw new Error("Reading PDFs is not supported on this device. Paste the text instead.");
  let text: string;
  try {
    const { extractText } = await import("unpdf");
    const bytes = new Uint8Array(await file.arrayBuffer());
    ({ text } = await extractText(bytes, { mergePages: true })); // one call: PDF.js owns the buffer afterwards
  } catch (e) {
    throw new Error(pdfError(e));
  }
  const clean = text.trim();
  if (!clean) throw new Error("That PDF has no readable text. Paste the text instead.");
  return capPdfText(clean);
}
