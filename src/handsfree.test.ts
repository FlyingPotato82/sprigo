import { test } from "node:test";
import assert from "node:assert/strict";
import { commandOf, DEFAULT_PHRASES, MEANING_MAX, normalizeCommand, type CommandPhrases } from "./handsfree.ts";

const cmd = (text: string, phrases: CommandPhrases = DEFAULT_PHRASES) => commandOf(text, phrases);

test("repeat is recognized in English and Turkish, whatever the case, punctuation and diacritics", () => {
  for (const t of ["repeat", "Repeat.", "repeat that", "say that again", "Say it again!", "Could you say that again?"]) {
    assert.deepEqual(cmd(t), { kind: "repeat" }, t);
  }
  for (const t of ["tekrar", "Tekrar eder misin?", "tekrar söyle", "tekrar soyle", "bir daha", "Bir daha söyle."]) {
    assert.deepEqual(cmd(t), { kind: "repeat" }, t);
  }
  assert.deepEqual(cmd("Please repeat."), { kind: "repeat" }); // ASR courtesies don't change the command
});

test("slower is recognized in both languages, including a diacritic-free transcript", () => {
  for (const t of ["slower", "Slow down", "speak slower", "a bit slower", "Can you speak more slowly?"]) {
    assert.deepEqual(cmd(t), { kind: "slower" }, t);
  }
  for (const t of ["yavaş", "Yavaş konuş.", "daha yavaş", "daha yavas konus", "Daha yavaş lütfen."]) {
    assert.deepEqual(cmd(t), { kind: "slower" }, t);
  }
});

test("stop ends the call only when it is the whole utterance", () => {
  for (const t of ["stop", "STOP!", "Please stop.", "stop the lesson", "end the call"]) {
    assert.deepEqual(cmd(t), { kind: "stop" }, t);
  }
  for (const t of ["dur", "Dur.", "dersi bitir"]) {
    assert.deepEqual(cmd(t), { kind: "stop" }, t);
  }
});

test("standalone phrases that are ordinary lesson words stay conversation", () => {
  // "kapat"/"bitir" are how a learner closes a window or says they finished; "bye"/"goodbye" are spoken to the tutor,
  // whose own `end` action handles them. "again"/"one more time" can answer the tutor's question.
  for (const t of ["kapat", "bitir", "goodbye", "bye", "bye bye", "görüşürüz", "hoşça kal", "again", "one more time", "stop the call"]) {
    assert.equal(cmd(t), null, t);
  }
});

test("a command word inside a sentence is conversation, not a command", () => {
  for (const t of [
    "I would like to stop learning grammar", "stop it", "don't stop the music", "we stopped at the corner",
    "the bus stops here", "I want a coffee and then we stop", "can we stop by the shop", "repeat after me please now",
    "I need to slow down my speaking", "burada dur", "biraz yavaş konuşabilir miyiz acaba",
  ]) assert.equal(cmd(t), null, t);
});

test("an ordinary sentence and empty or noise-only speech are not commands", () => {
  for (const t of ["I would like a coffee", "what time is it", "bu akşam ne yapıyoruz", "", "   ", "[BLANK_AUDIO]"]) {
    assert.equal(cmd(t), null, t);
  }
});

test("what does X mean extracts the word, in either word order", () => {
  assert.deepEqual(cmd("what does libro mean"), { kind: "what_means", word: "libro" });
  assert.deepEqual(cmd("What does 'libro' mean?"), { kind: "what_means", word: "libro" });
  assert.deepEqual(cmd("what's libro mean"), { kind: "what_means", word: "libro" });
  assert.deepEqual(cmd("what is serendipity mean"), { kind: "what_means", word: "serendipity" });
  assert.deepEqual(cmd("libro ne demek"), { kind: "what_means", word: "libro" });
  assert.deepEqual(cmd("libro anlamı ne"), { kind: "what_means", word: "libro" });
  assert.deepEqual(cmd("what does give up mean"), { kind: "what_means", word: "give up" }); // a short phrase is fine
});

test("what does X mean returns the word as the learner said it, not normalized", () => {
  assert.deepEqual(cmd("what does Glück mean"), { kind: "what_means", word: "Glück" });
  assert.deepEqual(cmd("What does café mean?"), { kind: "what_means", word: "café" });
  assert.deepEqual(cmd("what does 'Straße' mean"), { kind: "what_means", word: "Straße" });
  assert.deepEqual(cmd("Kitap ne demek?"), { kind: "what_means", word: "Kitap" });
  assert.deepEqual(cmd("what does GIVE UP mean"), { kind: "what_means", word: "GIVE UP" });
});

test("what does X mean with no word to explain is not a command", () => {
  for (const t of ["what does mean", "what does it mean", "what do you mean", "what does that mean", "what's this mean", "ne demek"]) {
    assert.equal(cmd(t), null, t);
  }
});

test("the looked-up word is capped so a whole sentence cannot become a dictionary lookup", () => {
  const word = cmd(`what does ${"a".repeat(MEANING_MAX + 20)} mean`);
  assert.deepEqual(word, { kind: "what_means", word: "a".repeat(MEANING_MAX) });
});

test("phrases come from the caller, so locales can add a language without touching the matcher", () => {
  const de: CommandPhrases = {
    repeat: ["wiederholen|noch einmal"], slower: ["langsamer|langsamer bitte"], stop: ["aufhören|tschüss"],
    whatMeans: { before: ["was bedeutet"] },
  };
  assert.deepEqual(cmd("Noch einmal!", de), { kind: "repeat" });
  assert.deepEqual(cmd("langsamer bitte", de), { kind: "slower" });
  assert.deepEqual(cmd("Tschüss", de), { kind: "stop" });
  assert.deepEqual(cmd("was bedeutet Glück", de), { kind: "what_means", word: "Glück" });
  assert.equal(cmd("repeat", de), null, "a language without the phrase listens normally");
});

test("normalizeCommand folds case, diacritics, apostrophes and punctuation", () => {
  assert.equal(normalizeCommand("  What's   THIS? "), "whats this");
  assert.equal(normalizeCommand("GÖRÜŞÜRÜZ"), "gorusuruz");
  assert.equal(normalizeCommand("a-bit"), "a-bit");
});
