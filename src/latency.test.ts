import { test } from "node:test";
import assert from "node:assert/strict";
import { mark, onSummary, steps, summary } from "./latency.ts";

test("a spoken turn reports every step and the total from the end of speech", () => {
  assert.equal(summary({ vad: 0, stt: 420, req: 425, llm: 1325, audio: 1625 }),
    "[latency] vad→stt 420ms · llm 900ms · →audio 300ms · total 1625ms");
});

test("a typed turn starts at the request; a long queue wait is shown", () => {
  assert.equal(summary({ req: 100, llm: 600, audio: 700 }), "[latency] llm 500ms · →audio 100ms · total 600ms");
  assert.match(summary({ vad: 0, stt: 300, req: 2300, llm: 2800, audio: 2900 }), /queue 2000ms/);
});

test("a streamed turn is timed from the first sentence; audio can come before the full reply", () => {
  assert.equal(summary({ req: 0, say: 600, audio: 850, llm: 1400 }), "[latency] say 600ms · llm 1400ms · →audio 250ms · total 850ms");
});

test("the same steps come back as numbers for the talk log", () => {
  // The talk log stores what the line prints, so a file and the console agree turn for turn.
  assert.deepEqual(steps({ vad: 0, stt: 420, req: 425, llm: 1325, audio: 1625 }),
    [["vad→stt", 420], ["llm", 900], ["→audio", 300], ["total", 1625]]);
  assert.deepEqual(steps({ req: 100, say: 700, llm: 1100, audio: 1150 }),
    [["say", 600], ["llm", 1000], ["→audio", 450], ["total", 1050]]);
});

test("a throwing talk-log listener cannot break the turn or the console line", () => {
  const seen: string[] = [];
  const info = console.info, store = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => "1" } as unknown as Storage; // the console line is on
  console.info = (x: unknown) => { seen.push(String(x)); };
  const stop = onSummary(() => { throw new Error("the log lost its disk"); });
  try {
    mark("req", 0); mark("llm", 900); mark("audio", 1200);
  } finally {
    stop(); console.info = info; globalThis.localStorage = store as Storage;
  }
  assert.deepEqual(seen, ["[latency] llm 900ms · →audio 300ms · total 1200ms"]);
});

test("an old talk's disposer does not silence a newer talk's listener", () => {
  const got: string[] = [];
  const stopOld = onSummary(() => got.push("old"));
  const stopNew = onSummary(() => got.push("new"));
  stopOld(); // the older screen closed after the newer one opened
  mark("req", 0); mark("llm", 100); mark("audio", 200);
  stopNew();
  assert.deepEqual(got, ["new"]);
});
