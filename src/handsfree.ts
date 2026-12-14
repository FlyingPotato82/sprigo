// Hands-free voice commands (#32): a pure matcher over the transcript, so the call decides "repeat/slower/stop/what
// does X mean" locally, with no model call and no latency. Tested by src/handsfree.test.ts; TutorCall runs it.
// Commands are whole utterances: a learner saying "stop" inside a sentence keeps the conversation going.

export type CommandKind = "repeat" | "slower" | "stop" | "what_means";
/** `word` only on `what_means`: what the learner asked about, spelled as they said it (bounded, see MEANING_MAX). */
export type Command = { kind: CommandKind; word?: string };

/** "what does X mean" comes in two word orders (English prefix + suffix, Turkish word + suffix), so the phrases are
 *  split around the word. `before` may be empty for a language that only puts the question after the word, and
 *  `after` may be empty for one whose question is all before it ("was bedeutet X"). */
export type WhatMeansPhrases = { before?: string[]; after?: string[] };
/** The recognized phrases, in the learner's native language and the course language. An entry may carry `|`
 *  alternatives ("tekrar|bir daha"); case and diacritics are ignored, so "yavaş" and "yavas" are the same phrase. */
export type CommandPhrases = { repeat: string[]; slower: string[]; stop: string[]; whatMeans: WhatMeansPhrases };

/** En + tr seeded (owner decision, 2026-12-13); other languages arrive as translations. */
export const DEFAULT_PHRASES: CommandPhrases = {
  repeat: [
    "repeat|repeat that|repeat please|say that again|say it again|can you repeat that|could you repeat that|can you say that again|could you say that again",
    "tekrar|tekrar et|tekrar eder misin|tekrar söyle|bir daha|bir daha söyle|bir kez daha|yine söyle",
  ],
  slower: [
    "slower|slow down|speak slower|speak more slowly|more slowly|a bit slower|can you speak slower|could you speak slower|can you speak more slowly|could you speak more slowly",
    "yavaş|yavaş konuş|daha yavaş|biraz yavaş|daha yavaş konuş|yavaşça",
  ],
  // Whole-utterance only, and only phrases that cannot be the learner's answer to the tutor: "kapat"/"bitir" and
  // "bye"/"goodbye" are ordinary words in a lesson, so the model's `end` action still handles those.
  stop: ["stop|stop the lesson|end the call", "dur|dersi bitir"],
  whatMeans: {
    before: ["what does|what is|what are|whats", "ne demek|ne anlama geliyor"],
    after: ["mean|means", "ne demek|ne anlama geliyor|anlamı ne|ne demek oluyor"],
  },
};

/** ~40 chars, as long as a word or a short phrase; a longer "word" is the learner talking, not a lookup. */
export const MEANING_MAX = 40;

/** Casefolded, diacritic-free, punctuation-free text; apostrophes vanish so "what's" reads as "whats". */
export function normalizeCommand(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[’'`]/g, "").replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
}

/** A normalized token with its span in the original text, so a matched word keeps the learner's spelling. */
type Token = { text: string; start: number; end: number };

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const at = m.index ?? 0;
    // Normalization may split one written token ("a/b" -> "a b"); both parts keep the original span.
    for (const part of normalizeCommand(m[0]).split(" ")) if (part) out.push({ text: part, start: at, end: at + m[0].length });
  }
  return out;
}

// ASR appends courtesies; they don't change the command, so "Please stop." is still stop.
const POLITE = new Set(["please", "lutfen"]); // normalized forms
const stripPolite = (tokens: Token[]) => {
  let a = 0, b = tokens.length;
  while (a < b && POLITE.has(tokens[a].text)) a++;
  while (b > a && POLITE.has(tokens[b - 1].text)) b--;
  return tokens.slice(a, b);
};

const alternativeTokens = (phrases: string[]) => phrases.flatMap((p) => p.split("|")).map(normalizeCommand).filter(Boolean);
const phraseTokens = (phrases: string[]) => alternativeTokens(phrases).map((p) => p.split(" ")).filter((p) => p.length);
/** Longest phrase first, so "what does" wins over "what" when both fit. */
const longestFirst = (p: string[][]) => [...p].sort((x, y) => y.join(" ").length - x.join(" ").length);

// A word that is only grammar ("what does it mean", "what do you mean") names nothing to explain.
const FUNCTION_WORDS = new Set([
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them", "my", "your", "his", "our", "their",
  "this", "that", "these", "those", "the", "a", "an", "do", "does", "did", "is", "are", "was", "were", "be", "been",
  "am", "what", "who", "which", "how", "why", "when", "where", "and", "or", "to", "of", "so", "bu", "su", "o",
  "bunu", "sunu", "onu", "bir",
]);

/** The span from the first to the last matched token, trimmed of quotes and punctuation, as the learner wrote it. */
const originalWord = (text: string, tokens: Token[]) =>
  text.slice(tokens[0].start, tokens[tokens.length - 1].end)
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .slice(0, MEANING_MAX).trim();

/** The word in a "what does X mean" utterance, or null when the phrase carries no word to explain. */
function meaningWord(text: string, said: Token[], p: WhatMeansPhrases): string | null {
  const words = said.map((t) => t.text);
  const before = longestFirst(phraseTokens(p.before ?? [])), after = longestFirst(phraseTokens(p.after ?? []));
  // With a suffix the question can be word + suffix (no prefix at all); without one the prefix must carry it.
  for (const prefix of after.length ? [...before, []] : before) {
    if (!prefix.every((w, i) => words[i] === w)) continue;
    const rest = words.slice(prefix.length), restTokens = said.slice(prefix.length);
    if (!rest.length) continue;
    for (const suffix of after.length ? after : [[]]) {
      if (suffix.length >= rest.length) continue; // a suffix longer than the words left leaves no word
      if (!suffix.every((w, i) => rest[rest.length - suffix.length + i] === w)) continue;
      const wordTokens = suffix.length ? restTokens.slice(0, rest.length - suffix.length) : restTokens;
      // No word, or only grammar ("what does it mean", "that's what I mean"): the tutor asks which word.
      if (wordTokens.some((t) => FUNCTION_WORDS.has(t.text))) continue;
      const word = originalWord(text, wordTokens);
      if (word) return word;
    }
  }
  return null;
}

/** The command a transcript is, or null for a normal conversation turn. */
export function commandOf(text: string, phrases: CommandPhrases): Command | null {
  const said = stripPolite(tokenize(text));
  if (!said.length) return null;
  const joined = said.map((t) => t.text).join(" ");
  const is = (p: string[]) => alternativeTokens(p).includes(joined);
  if (is(phrases.repeat)) return { kind: "repeat" };
  if (is(phrases.slower)) return { kind: "slower" };
  if (is(phrases.stop)) return { kind: "stop" };
  const word = meaningWord(text, said, phrases.whatMeans);
  return word ? { kind: "what_means", word } : null;
}
