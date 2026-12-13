import { test } from "node:test";
import assert from "node:assert/strict";
import { baseName, fileSize, MAX_ROWS, parseLogText } from "./logView.ts";

test("a talk event reads as time, type, who and text", () => {
  const line = JSON.stringify({ t: "2026-12-12T09:05:01.120Z", ms: 12, seq: 2, type: "turn", data: { who: "learner", text: "hola", via: "voice" } });
  const { rows, truncated } = parseLogText(line + "\n");
  assert.equal(truncated, null);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.at?.toISOString(), "2026-12-12T09:05:01.120Z");
  assert.equal(rows[0]!.type, "turn");
  assert.equal(rows[0]!.who, "learner");
  assert.equal(rows[0]!.text, "hola");
  assert.equal(rows[0]!.raw, line); // the whole event stays available under "Raw JSON"
});

test("an app log line uses its level, scope and message", () => {
  const { rows } = parseLogText(JSON.stringify({ t: "2026-12-13T08:04:00.000Z", lvl: "warn", scope: "judge", msg: "no answer" }));
  assert.deepEqual(
    { type: rows[0]!.type, who: rows[0]!.who, text: rows[0]!.text },
    { type: "warn", who: "judge", text: "no answer" },
  );
});

test("a reply keeps its spoken line, not the notes around it", () => {
  const line = JSON.stringify({ t: "2026-12-12T09:05:02.000Z", type: "reply", data: { who: "tutor", say: "¿Qué tal?", translation: "How are you?", action: "ask", notesCount: 2 } });
  assert.equal(parseLogText(line).rows[0]!.text, "¿Qué tal?");
});

test("the start line says what the call was made with", () => {
  const line = JSON.stringify({ t: "2026-12-12T09:05:00.000Z", ms: 0, seq: 0, type: "start", talkId: "3f2a", source: "tutor", character: "Mia", provider: "ollama", model: "qwen3.5:4b" });
  assert.equal(parseLogText(line).rows[0]!.text, "tutor · Mia · ollama qwen3.5:4b");
});

test("a truncation marker becomes a notice and not a row", () => {
  const text = '{"type":"truncated","size":9000000,"shown":5242880}\n{"t":"2026-12-12T09:05:00.000Z","type":"turn","data":{"text":"hola"}}\n';
  const { rows, truncated } = parseLogText(text);
  assert.deepEqual(truncated, { size: 9_000_000, shown: 5_242_880 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.text, "hola");
});

test("a line that is not JSON is shown as it is", () => {
  const { rows } = parseLogText('{"t":"2026-12-12T09:05:00.000Z","type":"turn"}\n{"t":"cut');
  assert.equal(rows.length, 2);
  assert.equal(rows[1]!.type, "");
  assert.equal(rows[1]!.text, '{"t":"cut');
});

test("blank lines, a missing time and an odd data shape do not throw", () => {
  const { rows } = parseLogText('\n\n{"type":"event","data":["a"]}\n{"t":"not a date","type":"latency","data":{"ms":120}}\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.at, null);
  assert.equal(rows[0]!.text, "");
  assert.equal(rows[1]!.at, null);
  assert.equal(rows[1]!.type, "latency");
});

test("file sizes read in the reader's units and file names lose their folder", () => {
  assert.equal(fileSize(512, "en"), "512B");
  assert.equal(fileSize(3_482, "en"), "3.4kB");
  assert.equal(fileSize(2_621_440, "en"), "2.5MB");
  assert.equal(baseName("talk/2026-12-12_0905_tutor_3f2a9c1e.jsonl"), "2026-12-12_0905_tutor_3f2a9c1e.jsonl");
  assert.equal(baseName("app/2026-12-13.jsonl"), "2026-12-13.jsonl");
});

test("the viewer caps its own rows, not the parse", () => {
  const many = Array.from({ length: MAX_ROWS + 1 }, (_, i) => JSON.stringify({ t: "2026-12-12T09:05:00.000Z", type: "turn", data: { text: String(i) } }));
  assert.equal(parseLogText(many.join("\n")).rows.length, MAX_ROWS + 1); // parsing is complete; the sheet slices
});

test("a prompt, its raw reply and a filler show their own text", () => {
  const text = [
    JSON.stringify({ t: "2026-12-12T09:05:01.000Z", type: "prompt", data: { feature: "tutor", system: "SYS", prompt: "learner: hi", raw: '{"say":"hello"}' } }),
    JSON.stringify({ t: "2026-12-12T09:05:02.000Z", type: "slow", data: { kind: "user_said", afterMs: 1200, filler: "Mm-hm" } }),
  ].join("\n");
  assert.deepEqual(parseLogText(text).rows.map((r) => r.text), ["learner: hi", "Mm-hm"]);
});
