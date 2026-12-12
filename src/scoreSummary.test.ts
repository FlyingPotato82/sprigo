// Run: pnpm test  (node --test, native TS type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { goodShare, scoreVerdict, topCorrections, type ScoreItem } from "./scoreSummary.ts";
import { SCORE_GOOD, type TurnScore } from "./turnScore.ts";

const s = (grammar: number, corrected = ""): TurnScore => ({ grammar, vocab: 80, fluency: 80, corrected, note: "" });
const item = (turn: number, score: TurnScore, text = `turn ${turn}`): ScoreItem => ({ turn, text, score });

test("a correction decides the label; grammar decides only a clean sentence", () => {
  assert.equal(scoreVerdict(s(99, "Yo soy Ana.")), "needs-work");
  assert.equal(scoreVerdict(s(99), true), "needs-work"); // the tutor corrected it inline
  assert.equal(scoreVerdict(s(SCORE_GOOD)), "good");
  assert.equal(scoreVerdict(s(SCORE_GOOD - 1)), "needs-work");
  assert.equal(scoreVerdict(s(100)), "good");
});

test("the label threshold separates the eval's correct and incorrect grammar averages", () => {
  assert.ok(SCORE_GOOD > 80, "an incorrect sentence at ~80 grammar is not good");
  assert.ok(SCORE_GOOD < 94, "a correct sentence at ~94 grammar is good");
});

test("goodShare counts labels, not numbers", () => {
  assert.deepEqual(goodShare([]), { good: 0, total: 0 });
  const items = [item(0, s(95)), item(1, s(70)), item(2, s(95, "Fixed.")), { ...item(3, s(95)), corrected: true }];
  assert.deepEqual(goodShare(items), { good: 1, total: 4 });
});

test("topCorrections takes the weakest grammar first, then the newest", () => {
  const items = [
    item(0, s(70, "Yo soy Ana.")),
    item(1, s(50, "Ayer fui.")),
    item(2, s(90, "")), // no correction to show
    item(3, s(70, "Yo soy Ana")), // same fix, different punctuation: one entry
    item(4, s(60, "Nosotros fuimos.")),
    item(5, s(60, "Ella tiene razón.")), // same grammar as turn 4, newer first
  ];
  assert.deepEqual(topCorrections(items).map((x) => x.turn), [1, 5, 4]);
  assert.deepEqual(topCorrections(items, 1).map((x) => x.turn), [1]);
  assert.deepEqual(topCorrections([]), []);
  assert.deepEqual(topCorrections([item(0, s(99, "Fixed."))]).map((x) => x.turn), [0]);
});
