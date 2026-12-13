// Hands-free voice commands (#32): a pure matcher over the transcript, so the call decides "repeat/slower/stop/what
// does X mean" locally, with no model call and no latency. Tested by src/handsfree.test.ts; TutorCall runs it.
// Commands are whole utterances: a learner saying "stop" inside a sentence keeps the conversation going.

export type CommandKind = "repeat" | "slower" | "stop" | "what_means";
/** `word` only on `what_means`: the word the learner asked about (bounded, see MEANING_MAX). */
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
    "repeat|repeat that|repeat please|say that again|say it again|again|one more time|can you repeat that|could you repeat that|can you say that again|could you say that again",
    "tekrar|tekrar et|tekrar eder misin|tekrar söyle|bir daha|bir daha söyle|bir kez daha|yine söyle",
  ],
  slower: [
    "slower|slow down|speak slower|speak more slowly|more slowly|a bit slower|can you speak slower|could you speak slower|can you speak more slowly|could you speak more slowly",
    "yavaş|yavaş konuş|daha yavaş|biraz yavaş|daha yavaş konuş|yavaşça",
  ],
  stop: [
    "stop|stop the call|end the call|end the lesson|finish the call|goodbye|good bye|bye|bye bye",
    "dur|bitir|kapat|görüşürüz|hoşça kal|dersi bitir|aramayı bitir|kapatabilirsin",
  ],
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

// ASR appends courtesies; they don't change the command, so "Please stop." is still stop.
const POLITE = new Set(["please", "lutfen"]); // normalized forms
const tidy = (text: string) => {
  const w = normalizeCommand(text).split(" ").filter(Boolean);
  while (w.length && POLITE.has(w[0])) w.shift();
  while (w.length && POLITE.has(w[w.length - 1])) w.pop();
  return w.join(" ");
};

const list = (phrases: string[]) => phrases.flatMap((p) => p.split("|")).map(normalizeCommand).filter(Boolean);
const longestFirst = (phrases: string[]) => list(phrases).sort((a, b) => b.length - a.length);

// A word that is only grammar ("what does it mean", "what do you mean") names nothing to explain.
const FUNCTION_WORDS = new Set([
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them", "my", "your", "his", "our", "their",
  "this", "that", "these", "those", "the", "a", "an", "do", "does", "did", "is", "are", "was", "were", "be", "been",
  "am", "what", "who", "which", "how", "why", "when", "where", "and", "or", "to", "of", "so", "bu", "su", "o",
  "bunu", "sunu", "onu", "bir",
]);

/** The word in a "what does X mean" utterance, or null when the phrase carries no word to explain. */
function meaningWord(said: string, p: WhatMeansPhrases): string | null {
  const before = longestFirst(p.before ?? []), after = p.after?.length ? longestFirst(p.after) : [];
  // With a suffix the question can be word + suffix (no prefix at all); without one the prefix must carry it.
  const prefixes = after.length ? [...before, ""] : before;
  for (const prefix of prefixes) {
    const rest = prefix === "" ? said : said.startsWith(`${prefix} `) ? said.slice(prefix.length + 1) : "";
    if (!rest) continue;
    for (const suffix of after.length ? after : [""]) {
      if (suffix && !rest.endsWith(` ${suffix}`)) continue;
      const word = suffix ? rest.slice(0, rest.length - suffix.length - 1).trim() : rest;
      // No word, or only grammar ("what does it mean", "that's what I mean"): the tutor asks which word.
      if (!word || word.split(" ").some((t) => FUNCTION_WORDS.has(t))) continue;
      const capped = word.slice(0, MEANING_MAX).trim();
      if (capped) return capped;
    }
  }
  return null;
}

/** The command a transcript is, or null for a normal conversation turn. */
export function commandOf(text: string, phrases: CommandPhrases): Command | null {
  const said = tidy(text);
  if (!said) return null;
  const is = (p: string[]) => list(p).includes(said);
  if (is(phrases.repeat)) return { kind: "repeat" };
  if (is(phrases.slower)) return { kind: "slower" };
  if (is(phrases.stop)) return { kind: "stop" };
  const word = meaningWord(said, phrases.whatMeans);
  return word ? { kind: "what_means", word } : null;
}
