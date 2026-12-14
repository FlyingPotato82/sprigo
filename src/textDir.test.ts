import { test } from "node:test";
import assert from "node:assert/strict";
import { dirOf } from "./textDir.ts";

test("right-to-left course languages, with or without a region", () => {
  for (const iso of ["fa", "ar", "he", "ur", "fa-IR", "ar_EG", "FA"]) assert.equal(dirOf(iso), "rtl", iso);
});

test("everything else is left to HTML's LTR default", () => {
  for (const iso of ["en", "tr", "de", "es", "fr", "hu", "ro", "nl", "pl", "ja", "", undefined]) assert.equal(dirOf(iso), undefined, String(iso));
});
