import { test } from "node:test";
import assert from "node:assert/strict";
import { replayOf, routeCommand, timeLeft, voiceCommand } from "./handsfreeCall.ts";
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

test("a normal call, ordinary speech and an echo all take today's turn path", () => {
  const hf = { handsfree: true, lastSay: "Hola" };
  assert.deepEqual(routeCommand("I would like a coffee", hf), { action: "turn" });
  assert.deepEqual(routeCommand("repeat", { ...hf, handsfree: false }), { action: "turn" });
  // The VAD start happened under the tutor's voice: it may be the tutor heard through the speakers, so never a command.
  assert.deepEqual(routeCommand("stop", { ...hf, echo: true }), { action: "turn" });
  assert.deepEqual(routeCommand("what does libro mean", { ...hf, echo: true }), { action: "turn" });
});

test("each command gets its action, and a replay carries the line and speed", () => {
  const hf = { handsfree: true, lastSay: "Hola, ¿qué tal?" };
  assert.deepEqual(routeCommand("repeat", hf), { action: "replay", line: "Hola, ¿qué tal?", slow: false });
  assert.deepEqual(routeCommand("slower", hf), { action: "replay", line: "Hola, ¿qué tal?", slow: true });
  assert.deepEqual(routeCommand("what does libro mean", hf), { action: "ask", word: "libro" });
  assert.deepEqual(routeCommand("stop", hf), { action: "end" });
});

test("a question to answer is routed even while the tutor is busy, so the call can queue it", () => {
  // The call queues this until the current turn ends; the route must still say what it is, never drop it.
  assert.deepEqual(
    routeCommand("libro ne demek", { handsfree: true, lastSay: "Hola", speaking: true, busy: true }),
    { action: "ask", word: "libro" },
  );
});

test("a replay never races the tutor: nothing said yet, or still speaking, is dropped not turned", () => {
  assert.deepEqual(routeCommand("repeat", { handsfree: true, lastSay: "" }), { action: "drop" });
  assert.deepEqual(routeCommand("slower", { handsfree: true, lastSay: "Hola", speaking: true }), { action: "drop" });
  assert.deepEqual(routeCommand("repeat", { handsfree: true, lastSay: "Hola", busy: true }), { action: "drop" });
});

test("the hands-free time left reads m:ss, rounds up, and never goes negative", () => {
  assert.equal(timeLeft(600_000, 0), "10:00");
  assert.equal(timeLeft(600_000, 1), "10:00"); // round up: the first second still shows the full ten
  assert.equal(timeLeft(600_000, 1_500), "9:59");
  assert.equal(timeLeft(59_000, 0), "0:59");
  assert.equal(timeLeft(1, 0), "0:01");
  assert.equal(timeLeft(0, 0), "0:00");
  assert.equal(timeLeft(1_000, 5_000), "0:00");
});
