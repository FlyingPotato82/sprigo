// The CEFR estimate (#224): thresholds, the minimum-data and window rules, noisy scores, trend, the course
// suggestion, and the gold-set check that keeps the heuristic honest.
// Run: pnpm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CEFR_MIN_TURNS, CEFR_THRESHOLDS, CEFR_WINDOW,
  bandForPoints, complexityPoints, estimateCefr, nextBand, prevBand, type ScoredTurn,
} from "./cefr.ts";
import { CEFR, type Cefr } from "./course.ts";
import { goldItemSchema, isCorrectItem, LEVELS, type GoldItem } from "./scoreMetrics.ts";

const gold = (lang: "en" | "es") => {
  const raw: unknown = JSON.parse(readFileSync(new URL(`../scripts/scoreGold/${lang}.json`, import.meta.url), "utf8"));
  return (raw as unknown[]).map((x) => goldItemSchema.parse(x));
};
const correct = (lang: "en" | "es", level?: Cefr) =>
  gold(lang).filter((x) => isCorrectItem(x) && (!level || x.level === level));
const turns = (texts: string[], grammar = 95, corrected = ""): ScoredTurn[] =>
  texts.map((text) => ({ text, grammar, corrected }));

test("each threshold is the exact boundary between two bands", () => {
  assert.equal(bandForPoints(0), "A1");
  assert.equal(bandForPoints(CEFR_THRESHOLDS[0] - 0.01), "A1");
  assert.equal(bandForPoints(CEFR_THRESHOLDS[0]), "A2");
  for (let i = 1; i < CEFR_THRESHOLDS.length; i++) assert.equal(bandForPoints(CEFR_THRESHOLDS[i]), CEFR[i + 1]);
  assert.equal(bandForPoints(100), "C2");
  assert.equal(nextBand("C2"), "C2"); // no band above C2
});

test("complexity rises with the sentence, not with the model score", () => {
  const simple = complexityPoints("I am a student.", "en");
  const complex = complexityPoints("Were it not for her intervention, the negotiations would have collapsed.", "en");
  assert.ok(simple < CEFR_THRESHOLDS[0], `${simple} stays A1`);
  assert.ok(complex > CEFR_THRESHOLDS[3], `${complex} reaches B2+`);
  assert.ok(complex > simple);
});

test("too few turns give no estimate; the window keeps the newest turns only", () => {
  assert.equal(estimateCefr([], "en"), null);
  assert.equal(estimateCefr(turns(Array(CEFR_MIN_TURNS - 1).fill("I am a student.")), "en"), null);
  const atMin = estimateCefr(turns(Array(CEFR_MIN_TURNS).fill("I am a student.")), "en")!;
  assert.equal(atMin.n, CEFR_MIN_TURNS);
  assert.equal(atMin.band, "A1");

  const many = estimateCefr(turns(Array(CEFR_WINDOW + 20).fill("I am a student.")), "en")!;
  assert.equal(many.n, CEFR_WINDOW);
});

test("noisy scores lower the band: many corrections at the same complexity cost a level", () => {
  const b2 = correct("en", "B2").slice(0, 10).map((x) => x.text);
  const sample = [...b2, ...b2.slice(0, 5)]; // 15 turns
  const clean = estimateCefr(turns(sample), "en")!;
  const messy = estimateCefr(turns(sample, 60, "The proposal is likely to be accepted."), "en")!;
  assert.ok(clean.points > messy.points + 10, `${clean.points.toFixed(1)} vs ${messy.points.toFixed(1)}`);
  assert.ok(CEFR.indexOf(messy.band) < CEFR.indexOf(clean.band), `${clean.band} → ${messy.band}`);
  assert.equal(messy.goodShare, 0);
});

test("a thin or scattered sample is low confidence and shows as a range around the estimate", () => {
  // One-word simplicity next to a C2 inversion: the halves disagree wildly, so the band alone would mislead.
  const mixed = Array.from({ length: CEFR_MIN_TURNS }, (_, i) =>
    i % 2 ? "I am a student." : "Were it not for her intervention, the negotiations would have collapsed.");
  const e = estimateCefr(turns(mixed), "en")!;
  assert.equal(e.confidence, "low");
  assert.notEqual(e.low, e.high); // never a single misleading band
  assert.equal(e.low, prevBand(e.band)); // the range straddles the estimate (m14)
  assert.equal(e.high, nextBand(e.band));
});

test("a few tight turns are a medium estimate, not automatically a low one", () => {
  const e = estimateCefr(turns(Array(CEFR_MIN_TURNS).fill("I am a student.")), "en")!;
  assert.equal(e.confidence, "medium", "15 uniform turns are a fair estimate (m15)");
  assert.equal(e.low, e.high);
});

test("a turn without text cannot crash the estimate", () => {
  const rows = turns(Array(CEFR_MIN_TURNS).fill("I am a student."));
  rows[0] = { ...rows[0], text: "" };
  rows[1] = { ...rows[1], text: undefined as unknown as string };
  const e = estimateCefr(rows, "en");
  assert.ok(e, "missing text is read as an empty sentence");
  assert.equal(e!.band, "A1");
});

test("trend compares the older and newer halves, not the whole window", () => {
  // Rows are newest first, as listTurnScores returns them.
  const newerComplex = turns(correct("en", "C1").slice(0, 10).map((x) => x.text));
  const olderSimple = turns(correct("en", "A1").slice(0, 10).map((x) => x.text));
  assert.equal(estimateCefr([...newerComplex, ...olderSimple], "en")!.trend, "up");
  assert.equal(estimateCefr([...olderSimple, ...newerComplex], "en")!.trend, "down");
  assert.equal(estimateCefr([...newerComplex, ...newerComplex], "en")!.trend, "steady");
});

test("an odd window keeps every row: the older half takes the middle turn too", () => {
  const newerComplex = correct("en", "C1").slice(0, 10).map((x) => x.text);
  const olderSimple = correct("en", "A1").slice(0, 11).map((x) => x.text);
  // 21 rows: newer = 10 most recent, older = the remaining 11, so nothing is dropped (M3).
  const up = estimateCefr(turns([...newerComplex, ...olderSimple]), "en")!;
  assert.equal(up.n, 21);
  assert.equal(up.trend, "up");
  const down = estimateCefr(turns([...olderSimple, ...newerComplex]), "en")!;
  assert.equal(down.n, 21);
  assert.equal(down.trend, "down");
});

test("a course suggestion needs both halves on the same side; it only steps one band", () => {
  const c1 = correct("en", "C1").slice(0, 10).map((x) => x.text);
  const sustained = estimateCefr(turns(Array(2).fill(c1).flat()), "en", "A2")!;
  assert.deepEqual(sustained.suggestion, { direction: "up", target: "B1" });

  const a1 = correct("en", "A1").slice(0, 10).map((x) => x.text);
  const swinging = estimateCefr([...turns(c1), ...turns(a1)], "en", "A2")!;
  assert.equal(swinging.suggestion, null, "one half above is not sustained");

  assert.equal(estimateCefr(turns(Array(2).fill(c1).flat()), "en")!.suggestion, null, "no course, no suggestion");
});

test("gold set: the rolling window lands in each level's own band", () => {
  let exact = 0, withinOne = 0;
  for (const lang of ["en", "es"] as const) {
    const means: number[] = [];
    for (const level of LEVELS) {
      const rows = turns(correct(lang, level).map((x) => x.text));
      const e = estimateCefr(rows, lang)!;
      assert.ok(e, `${lang} ${level}`);
      const off = Math.abs(CEFR.indexOf(e.band) - CEFR.indexOf(level));
      assert.ok(off <= 1, `${lang} ${level}: ${e.band}`);
      exact += off === 0 ? 1 : 0;
      withinOne += off <= 1 ? 1 : 0;
      means.push(CEFR.indexOf(e.band));
    }
    for (let i = 1; i < means.length; i++) assert.ok(means[i] >= means[i - 1], `${lang}: predicted bands must not fall`);
  }
  console.log(`gold window: ${exact}/12 exact band, ${withinOne}/12 within ±1`);
  assert.ok(exact >= 10, `${exact}/12 exact`);
  assert.equal(withinOne, 12);
});

test("gold set: per-sentence bands stay usable, and the test reports the real numbers", () => {
  let n = 0, exact = 0, withinOne = 0;
  for (const lang of ["en", "es"] as const) {
    for (const item of gold(lang).filter(isCorrectItem)) {
      const predicted = bandForPoints(complexityPoints(item.text, lang));
      const off = Math.abs(CEFR.indexOf(predicted) - CEFR.indexOf(item.level));
      n++;
      exact += off === 0 ? 1 : 0;
      withinOne += off <= 1 ? 1 : 0;
    }
  }
  console.log(`gold per sentence: ${exact}/${n} exact (${Math.round((exact / n) * 100)}%), ${withinOne}/${n} within ±1 (${Math.round((withinOne / n) * 100)}%)`);
  assert.ok(exact / n >= 0.5, "at least half of the gold sentences in their own band");
  assert.ok(withinOne / n >= 0.85, "at least 85% within one band");
});

// Holdout (#224): CEFR_THRESHOLDS were read off medians of this same gold set, so the numbers above flatter the
// heuristic. These two checks fit the same rule on half the data (or on the other language) and report the honest
// result on what was held back. They are deliberately modest: a monotonic order and a majority within ±1 band.
const medianOf = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
/** Cutoffs read off per-level medians, the same midpoint rule the shipped thresholds came from. */
function fitCutoffs(items: GoldItem[], lang: "en" | "es"): number[] {
  const m = LEVELS.map((lv) => medianOf(items.filter((x) => x.level === lv).map((x) => complexityPoints(x.text, lang))));
  return m.slice(1).map((x, i) => (m[i] + x) / 2);
}
const bandIndexAt = (points: number, cuts: number[]): number => {
  const i = cuts.findIndex((c) => points < c);
  return i === -1 ? CEFR.length - 1 : i;
};
/** Per-sentence exact / ±1 counts and the median predicted band index per true level (for the ordering check). */
function heldout(items: GoldItem[], lang: "en" | "es", cuts: number[]) {
  let exact = 0, withinOne = 0;
  const predicted: number[][] = LEVELS.map(() => []);
  for (const item of items) {
    const truth = LEVELS.indexOf(item.level);
    const guess = bandIndexAt(complexityPoints(item.text, lang), cuts);
    const off = Math.abs(guess - truth);
    exact += off === 0 ? 1 : 0;
    withinOne += off <= 1 ? 1 : 0;
    predicted[truth].push(guess);
  }
  return { n: items.length, exact, withinOne, median: predicted.map((v) => (v.length ? medianOf(v) : null)) };
}
const nonDecreasing = (v: (number | null)[]) => {
  const seen = v.filter((x): x is number => x !== null);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], `order fell: ${seen.join(" → ")}`);
};

test("holdout: cutoffs fitted on even gold items still place the odd ones", () => {
  for (const lang of ["en", "es"] as const) {
    const all = gold(lang).filter(isCorrectItem);
    const train = all.filter((_, i) => i % 2 === 0), held = all.filter((_, i) => i % 2 === 1);
    const cuts = fitCutoffs(train, lang);
    const r = heldout(held, lang, cuts);
    nonDecreasing(r.median);
    // The window the UI shows: the median sentence of each held-out level, banded with the fitted cutoffs.
    let windowExact = 0, windowWithin = 0;
    for (const lv of LEVELS) {
      const points = medianOf(held.filter((x) => x.level === lv).map((x) => complexityPoints(x.text, lang)));
      const off = Math.abs(bandIndexAt(points, cuts) - LEVELS.indexOf(lv));
      windowExact += off === 0 ? 1 : 0;
      windowWithin += off <= 1 ? 1 : 0;
    }
    console.log(`holdout ${lang} (fit on even, test on odd): per sentence ${r.exact}/${r.n} exact, ${r.withinOne}/${r.n} ±1; window ${windowExact}/6 exact, ${windowWithin}/6 ±1`);
    assert.ok(r.withinOne / r.n >= 0.8, `${r.withinOne}/${r.n} within one band`);
    assert.ok(r.exact / r.n >= 0.4, `${r.exact}/${r.n} exact`);
    assert.ok(windowWithin >= 5, `${windowWithin}/6 windows within one band`);
  }
});

test("holdout: cutoffs fitted on English still place Spanish, with no per-language tuning", () => {
  const cuts = fitCutoffs(gold("en").filter(isCorrectItem), "en");
  const r = heldout(gold("es").filter(isCorrectItem), "es", cuts);
  nonDecreasing(r.median);
  console.log(`holdout en→es: per sentence ${r.exact}/${r.n} exact, ${r.withinOne}/${r.n} ±1`);
  assert.ok(r.withinOne / r.n >= 0.8, `${r.withinOne}/${r.n} within one band`);
  assert.ok(r.exact / r.n >= 0.4, `${r.exact}/${r.n} exact`);
});

// The numbers the app actually ships, measured on data the thresholds were not read off (M5).
test("holdout: the shipped thresholds place the odd-index gold items", () => {
  for (const lang of ["en", "es"] as const) {
    const held = gold(lang).filter(isCorrectItem).filter((_, i) => i % 2 === 1);
    let withinOne = 0;
    for (const item of held) {
      const off = Math.abs(CEFR.indexOf(bandForPoints(complexityPoints(item.text, lang))) - CEFR.indexOf(item.level));
      withinOne += off <= 1 ? 1 : 0;
    }
    let windowWithin = 0;
    for (const lv of LEVELS) {
      const points = medianOf(held.filter((x) => x.level === lv).map((x) => complexityPoints(x.text, lang)));
      const band = bandForPoints(points);
      const off = Math.abs(CEFR.indexOf(band) - LEVELS.indexOf(lv));
      windowWithin += off <= 1 ? 1 : 0;
      assert.ok(off <= 1, `${lang} ${lv} window: ${band}`);
    }
    console.log(`ship ${lang} odd holdout: per sentence ${withinOne}/${held.length} ±1; windows ${windowWithin}/6 ±1`);
    assert.ok(withinOne / held.length >= 0.8, `${withinOne}/${held.length} within one band`);
  }
});
