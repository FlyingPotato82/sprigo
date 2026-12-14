import { test } from "node:test";
import assert from "node:assert/strict";
import { replayOf, voiceCommand } from "./handsfreeCall.ts";
import { DEFAULT_PHRASES } from "./handsfree.ts";

test("commands count only in hands-free mode, so a normal call keeps every word as conversation", () => {
  for (const t of ["repeat", "slower", "stop", "what does libro mean"]) {
    assert.equal(voiceCommand(t, false), null, t);
  }
  assert.deepEqual(voiceCommand("repeat", true), { kind: "repeat" });
  assert.deepEqual(voiceCommand("Slower, please", true), { kind: "slower" });
  assert.deepEqual(voiceCommand("stop", true), { kind: "stop" });
  assert.deepEqual(voiceCommand("what does libro mean", true), { kind: "what_means", word: "libro" });
  assert.equal(voiceCommand("I would like a coffee", true), null); // ordinary speech is still a turn
});

test("the matcher takes the phrases it is given, so a course language can add its own", () => {
  const phrases = { ...DEFAULT_PHRASES, repeat: ["de nuevo"] };
  assert.deepEqual(voiceCommand("de nuevo", true, phrases), { kind: "repeat" });
  assert.equal(voiceCommand("repeat", true, phrases), null);
});

test("repeat and slower replay the last line; slower flags the slower speed", () => {
  assert.deepEqual(replayOf({ kind: "repeat" }, "Hola, ¿qué tal?"), { line: "Hola, ¿qué tal?", slow: false });
  assert.deepEqual(replayOf({ kind: "slower" }, "Hola, ¿qué tal?"), { line: "Hola, ¿qué tal?", slow: true });
});

test("nothing to replay yet, and commands that are not a replay, give null", () => {
  assert.equal(replayOf({ kind: "repeat" }, ""), null);
  assert.equal(replayOf({ kind: "slower" }, "   "), null);
  assert.equal(replayOf({ kind: "stop" }, "Hola"), null);
  assert.equal(replayOf({ kind: "what_means", word: "libro" }, "Hola"), null);
});
