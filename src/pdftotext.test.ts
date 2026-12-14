import { test } from "node:test";
import assert from "node:assert/strict";
import { PDF_MAX_BYTES, PDF_TEXT_MAX, capPdfText, extractPdfText, pdfError, pdfPickError, pdfExtractionSupported } from "./pdftotext.ts";
import { REFERENCE_INPUT_MAX } from "./rehearsal.ts";

const file = (name: string, size: number, type?: string) => ({ name, size, type, arrayBuffer: async () => new ArrayBuffer(0) });

test("extracted text is capped at what the textarea allows, so the box never holds more than its maxLength", () => {
  assert.equal(PDF_TEXT_MAX, REFERENCE_INPUT_MAX);
  assert.equal(capPdfText("a".repeat(11), 10), "a".repeat(10));
  // The ceiling is UTF-16 units: a pair needs two, so it is dropped whole rather than halved.
  assert.equal(capPdfText("a".repeat(9) + "😀", 10), "a".repeat(9));
  assert.equal(capPdfText("😀".repeat(6), 11), "😀".repeat(5));
});

test("the guard accepts a real PDF and refuses the rest with something to do next", () => {
  assert.equal(pdfPickError(file("ad.pdf", 2048, "application/pdf")), "");
  assert.equal(pdfPickError(file("agenda.PDF", 10)), ""); // the extension alone is enough
  assert.match(pdfPickError(file("ad.txt", 2048, "text/plain")), /Choose a PDF file/);
  assert.match(pdfPickError(file("ad.pdf", 0)), /empty/);
  assert.match(pdfPickError(file("ad.pdf", PDF_MAX_BYTES + 1)), /larger than 10 MB/);
  assert.match(pdfPickError(file("ad.pdf", 3 * 1024 * 1024), 2 * 1024 * 1024), /larger than 2 MB/);
});

test("a thrown PDF.js error becomes one readable sentence", () => {
  const locked = Object.assign(new Error("No password given"), { name: "PasswordException" });
  assert.match(pdfError(locked), /password-protected/);
  assert.match(pdfError(new Error("Invalid PDF structure")), /Could not read that PDF/);
  assert.match(pdfError("nope"), /Could not read that PDF/); // a non-Error throw is still handled
});

test("a refused file never reaches the parser", async () => {
  await assert.rejects(extractPdfText(file("notes.txt", 100, "text/plain")), /Choose a PDF file/);
  await assert.rejects(extractPdfText(file("huge.pdf", PDF_MAX_BYTES + 1)), /larger than 10 MB/);
});

test("the feature detect answers a boolean, so the picker can hide itself", () => {
  assert.equal(typeof pdfExtractionSupported(), "boolean");
});
