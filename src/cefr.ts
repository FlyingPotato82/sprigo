// Speaking level from scored turns (#224): a rolling window of the learner's own sentences → a CEFR band.
// The #223 eval showed model scores measure correctness, not level (correct sentences score ~89–96 at every level),
// so the band comes from text complexity and the scores only gate it: many errors at a complexity lower the band.
// Language-aware markers for the gold languages (en, es); other courses fall back to structure and word length.
// Pure and tested by src/cefr.test.ts; the model's `vocab` number is deliberately unused (it inverted on gemma).
import { CEFR, type Cefr } from "./course.ts";
import { SCORE_GOOD } from "./turnScore.ts";

export const CEFR_BANDS = CEFR;
export type CefrBand = Cefr;

/** Course languages the marker lists and thresholds are calibrated on; the UI estimates these only (#224). */
export const CEFR_LANGS = ["en", "es"] as const;

/** The estimate needs this many scored turns; below it the UI asks the learner to talk a bit more. */
export const CEFR_MIN_TURNS = 15;
/** Only the newest turns count, so an old level does not hold a growing learner back. */
export const CEFR_WINDOW = 40;
/** A sustained change needs both halves of the window (older and newer) on the same side. */
export const CEFR_HALF_MIN = 8;
/** Points between the two halves before the trend counts as up or down rather than steady. */
export const CEFR_TREND_STEP = 6;

/**
 * Complexity points → band cutoffs, one place for every threshold. A sentence under 14 points is A1, under 22 A2,
 * under 37 B1, under 49 B2, under 59 C1, the rest C2. Calibrated on the correct sentences of the gold set
 * (scripts/scoreGold/en.json, es.json): per-level medians 10/22/37/45/58/64 (en) and 9/17/26/44/50/65 (es),
 * which puts every level median in its own band. On that same set, per sentence the bands are right 56% of the time
 * and within one 93%. That is an upper bound, because the cutoffs were read off it: fitting on even items and testing
 * the odd ones, or fitting on en and testing es, gives about half exact and 84–93% within one band (src/cefr.test.ts).
 * The rolling window's median, which is what the UI shows, holds to within one band in 12/12 of those holdouts.
 */
export const CEFR_THRESHOLDS = [14, 22, 37, 49, 59] as const;

/** Points taken off for messy sentences: control is part of a level, but it only ever lowers the band. */
export const ACCURACY_GATE = [
  { goodShare: 0.8, penalty: 0 }, // a mostly clean window: complexity speaks for itself
  { goodShare: 0.5, penalty: 5 },
  { goodShare: 0.25, penalty: 10 },
  { goodShare: 0, penalty: 16 }, // mostly corrections: one to two bands below the raw complexity
] as const;

type Patterns = { basic?: RegExp; advanced?: RegExp; formal?: RegExp; perfect?: RegExp; passive?: RegExp; longWord: number };

// `basic`: subordination that appears from A2 on. `advanced`: B2-ish connectives and conditionals.
// `formal`: C1/C2 frames (inversion, idioms, formal fixed phrases) that are rare in simple speech.
// `perfect`/`passive`: compound forms, a weaker signal than the frames above.
const PATTERNS: Record<string, Patterns> = {
  en: {
    basic: /\b(that|which|who|whom|whose|when|where|if|because|since|while|before|after|until|as|than)\b/gi,
    advanced: /\b(although|though|whereas|unless|whether|despite|in spite of|however|nevertheless|therefore|moreover|furthermore|hence|thus|rather than|instead of|by the time|even though|provided that|as long as|given that)\b/gi,
    formal: /\b(by no means|insofar as|under no circumstances|no sooner|scarcely|hardly had|nothing if not|would sooner|had it not been|were it not|not only|but also|in that|albeit|notwithstanding|call into question|called into question|stops short|so compelling|however well|it is by no means|cannot be overstated|little did|not until|far from|if anything|for all practical purposes)\b/gi,
    perfect: /\b(have|has|had|would have|could have|should have|might have)\s+\w+(ed|en|wn|ne)\b/gi,
    passive: /\b(is|are|was|were|be|been|being)\s+\w+(ed|en)\b/gi,
    longWord: 7,
  },
  es: {
    basic: /\b(que|quien|quienes|cuyo|cuya|cuando|donde|si|porque|como|mientras|antes de que|después de que|hasta que|para que)\b/gi,
    advanced: /\b(aunque|pese a|a pesar de|sin embargo|no obstante|por lo tanto|además|asimismo|en lugar de|en vez de|siempre que|a menos que|en cuanto|con tal de|mientras que|sino)\b/gi,
    formal: /\b(de haber|de no haber|habría|hubiera|hubiese|no solo|sino que|bajo ninguna circunstancia|en la medida en que|por muy|apenas|en absoluto|fuera de toda duda|en entredicho|se queda corto|no era sino|nada menos que|en modo alguno|de ningún modo|lejos de|si cabe|en tela de juicio|no es hasta|poco sospechaba|a efectos prácticos)\b/gi,
    perfect: /\b(he|has|ha|hemos|han|había|habían|habría|habrían|hubiera|hubiese|hubo)\s+\w+(ado|ido|to|cho)\b/gi,
    passive: /\b(es|son|era|eran|fue|fueron|sea|sean|está|están|estaba)\s+\w+(ado|ido|to|cho)\b/gi,
    longWord: 8,
  },
};
// Other courses: no marker lists yet, so length and clause punctuation carry the estimate (documented weakest case).
const GENERIC: Patterns = { longWord: 8 };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The parts of a scored turn this estimate needs; src/turnScores.ts rows satisfy it as they are. */
export type ScoredTurn = { text: string; grammar: number; corrected?: string };

export type ComplexityFeatures = {
  words: number; sentences: number; wordsPerSentence: number; longWordShare: number;
  basic: number; advanced: number; formal: number; perfect: number; passive: number; commas: number;
};

const count = (re: RegExp | undefined, text: string) => (re ? (text.match(re) ?? []).length : 0);

/** Readable features, exported because the gold-set test reports what drove each band. */
export function complexityFeatures(text: string, lang = "en"): ComplexityFeatures {
  const p = PATTERNS[lang] ?? GENERIC;
  const words = text.match(/[\p{L}\p{N}']+/gu) ?? [];
  const term = text.match(/[.!?…]+(?=\s|$)/g) ?? [];
  const sentences = Math.max(1, term.length); // transcribed speech often has no final stop
  const long = words.filter((w) => w.length >= p.longWord).length;
  return {
    words: words.length,
    sentences,
    wordsPerSentence: words.length / sentences,
    longWordShare: words.length ? long / words.length : 0,
    basic: count(p.basic, text),
    advanced: count(p.advanced, text),
    formal: count(p.formal, text),
    perfect: count(p.perfect, text),
    passive: count(p.passive, text),
    commas: (text.match(/[,;:—]/g) ?? []).length,
  };
}

/**
 * One sentence on the same 0–100 scale as CEFR_THRESHOLDS: sentence length, lexical sophistication (long-word
 * share), formal frames, clause density and compound tenses. No model call and no scoring input.
 */
export function complexityPoints(text: string, lang = "en"): number {
  const f = complexityFeatures(text, lang);
  const clauseDensity = (f.basic * 0.3 + f.advanced + f.commas * 0.4) / 2;
  // A long word in a four-word sentence is not sophistication: lexical credit needs a little material to rest on.
  const lexical = clamp01((f.longWordShare - 0.05) / 0.25) * clamp01(f.words / 8);
  return clamp01((f.wordsPerSentence - 5) / 8) * 34
    + lexical * 26
    + clamp01(f.formal / 1.5) * 26
    + clamp01(clauseDensity) * 9
    + clamp01((f.perfect + f.passive) / 2) * 5;
}

export function bandForPoints(points: number): CefrBand {
  const i = CEFR_THRESHOLDS.findIndex((cut) => points < cut);
  return CEFR_BANDS[i === -1 ? CEFR_BANDS.length - 1 : i];
}

export const bandIndex = (band: CefrBand) => CEFR_BANDS.indexOf(band);
export const nextBand = (band: CefrBand): CefrBand => CEFR_BANDS[Math.min(CEFR_BANDS.length - 1, bandIndex(band) + 1)];
export const prevBand = (band: CefrBand): CefrBand => CEFR_BANDS[Math.max(0, bandIndex(band) - 1)];

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const stddev = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length);
};

/** A clean turn is one the #223 verdict calls good: no correction and grammar at or above the "good" cut. */
export const cleanTurn = (t: ScoredTurn) => !t.corrected?.trim() && t.grammar >= SCORE_GOOD;

const penaltyFor = (goodShare: number) => ACCURACY_GATE.find((g) => goodShare >= g.goodShare)?.penalty ?? 0;

export type Confidence = "low" | "medium" | "high";
export type Trend = "up" | "steady" | "down";
export type LevelSuggestion = { direction: "up" | "down"; target: CefrBand };

export type CefrEstimate = {
  band: CefrBand;
  /** Display range: the estimate with one band either side when the sample cannot be trusted, otherwise `band` alone. */
  low: CefrBand;
  high: CefrBand;
  confidence: Confidence;
  n: number;
  goodShare: number;
  points: number;
  trend: Trend | null;
  /** A course-level change that has stayed true across both halves of the window; never applied automatically. */
  suggestion: LevelSuggestion | null;
};

/** The newest `CEFR_WINDOW` turns, aggregated by median so one odd sentence cannot move the band. */
export function estimateCefr(rows: ScoredTurn[], lang = "en", currentLevel?: Cefr): CefrEstimate | null {
  // Rows arrive newest first (src/turnScores.ts); a scored turn without text just contributes an empty sentence.
  const recent = rows.slice(0, CEFR_WINDOW);
  const n = recent.length;
  if (n < CEFR_MIN_TURNS) return null;

  const textOf = (r: ScoredTurn) => r.text ?? "";
  const points = recent.map((r) => complexityPoints(textOf(r), lang));
  const goodShare = recent.filter(cleanTurn).length / n;
  const spread = stddev(points);
  const adjusted = Math.max(0, median(points) - penaltyFor(goodShare));
  const band = bandForPoints(adjusted);

  // Few turns are not automatically "low": a short but tight sample still says something (m15).
  const confidence: Confidence = spread > 22 || goodShare < 0.4
    ? "low"
    : n >= 25 && spread <= 14 && goodShare >= 0.6 ? "high" : "medium";

  // Older and newer halves of the same newest-first window: the trend, and proof that a course change has held
  // rather than spiked once. `half` rounds down, so the older half takes the middle turn when n is odd.
  const half = Math.floor(n / 2);
  const newer = recent.slice(0, half), older = recent.slice(half);
  let trend: Trend | null = null, suggestion: LevelSuggestion | null = null;
  if (half >= CEFR_HALF_MIN) {
    const newerPoints = median(newer.map((r) => complexityPoints(textOf(r), lang)))
      - penaltyFor(newer.filter(cleanTurn).length / newer.length);
    const olderPoints = median(older.map((r) => complexityPoints(textOf(r), lang)))
      - penaltyFor(older.filter(cleanTurn).length / older.length);
    const delta = newerPoints - olderPoints;
    trend = delta >= CEFR_TREND_STEP ? "up" : delta <= -CEFR_TREND_STEP ? "down" : "steady";

    if (currentLevel && confidence !== "low" && band !== currentLevel) {
      const newerBand = bandForPoints(newerPoints), olderBand = bandForPoints(olderPoints), cur = bandIndex(currentLevel);
      const up = bandIndex(newerBand) > cur && bandIndex(olderBand) > cur;
      const down = bandIndex(newerBand) < cur && bandIndex(olderBand) < cur;
      if (up || down) suggestion = { direction: up ? "up" : "down", target: up ? nextBand(currentLevel) : prevBand(currentLevel) };
    }
  }

  return {
    band,
    low: confidence === "low" ? prevBand(band) : band,
    high: confidence === "low" ? nextBand(band) : band,
    confidence,
    n,
    goodShare,
    points: adjusted,
    trend,
    suggestion,
  };
}
