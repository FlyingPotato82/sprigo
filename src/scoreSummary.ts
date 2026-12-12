// What the UI makes of a saved score (#223): one good/needs-work label per sentence and the few corrections worth
// repeating at the end of a talk. Pure, tested by src/scoreSummary.test.ts; numbers stay in the database for #224.
import { scoreLabel, type ScoreLabel, type TurnScore } from "./turnScore.ts";

/** One scored learner turn, in the order it was said; `corrected` is the tutor's own inline correction, if any. */
export type ScoreItem = { turn: number; text: string; score: TurnScore; corrected?: boolean };

/**
 * A correction anywhere (the tutor's inline one or the scorer's) decides the label; grammar decides only clean
 * sentences. The scorer already blanks `corrected` when the sentence needed no change, so this stays one rule.
 *
 * Grammar only, on purpose: the eval showed the vocabulary axis unreliable and even inverted on gemma, so a verdict
 * built from it would mislead. `overallScore` is kept for the progress work in #224.
 */
export function scoreVerdict(s: TurnScore, corrected = false): ScoreLabel {
  return corrected || s.corrected.trim() ? "needs-work" : scoreLabel(s.grammar);
}

export const goodShare = (items: ScoreItem[]) => {
  const good = items.filter((x) => scoreVerdict(x.score, x.corrected) === "good").length;
  return { good, total: items.length };
};

const norm = (s: string) => s.toLocaleLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim();

/** The corrections to show at the end: the weakest grammar first, newest first on a tie, each wording once. */
export function topCorrections(items: ScoreItem[], n = 3): ScoreItem[] {
  const seen = new Set<string>();
  return items
    .filter((x) => x.score.corrected.trim())
    .sort((a, b) => a.score.grammar - b.score.grammar || b.turn - a.turn)
    .filter((x) => {
      const k = norm(x.score.corrected);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, n);
}
