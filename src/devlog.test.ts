import { test } from "node:test";
import assert from "node:assert/strict";
import { appLogName, devModeOn, hashText, LOG_LINE_MAX, log, logLine, promptData, redact, RETENTION_MS, scrub, sweepCutoff, talkLogName } from "./devlog.ts";
import type { Trace } from "./ai.ts";

test("file names use the local date and stay on one path segment", () => {
  assert.equal(appLogName(new Date(2026, 11, 13, 8, 4)), "app/2026-12-13.jsonl");
  assert.equal(talkLogName("3f2a9c1e-77bd-4a0e-9d3b-2f1c0a9e5d11", "tutor", new Date(2026, 11, 12, 9, 5)),
    "talk/2026-12-12_0905_tutor_3f2a9c1e.jsonl");
  // An id with separators cannot escape talk/: the Rust side would reject the name anyway.
  assert.equal(talkLogName("../../etc/passwd", "chat", new Date(2026, 0, 2, 23, 59)), "talk/2026-01-02_2359_chat_etcpassw.jsonl");
  assert.equal(talkLogName("", "rehearsal", new Date(2026, 0, 2, 0, 0)), "talk/2026-01-02_0000_rehearsal_talk.jsonl");
});

test("retention cuts off fourteen days before now", () => {
  const now = Date.UTC(2026, 11, 13);
  assert.equal(RETENTION_MS, 14 * 24 * 60 * 60 * 1000);
  assert.equal(sweepCutoff(now), now - 14 * 24 * 60 * 60 * 1000);
});

test("redaction replaces secret fields at every depth and reads errors", () => {
  const input = {
    provider: "openai",
    apiKey: "sk-live-1",
    nested: { API_KEY: "sk-live-2", authorization: "Bearer x", list: [{ key: "k" }, { model: "gpt" }] },
    error: new Error("boom"),
    at: new Date(0),
  };
  const text = JSON.stringify(redact(input));
  assert.equal(text.includes("sk-live"), false);
  assert.equal(text.includes("Bearer x"), false);
  assert.match(text, /"apiKey":"\[redacted\]"/);
  assert.match(text, /"API_KEY":"\[redacted\]"/);
  assert.match(text, /"authorization":"\[redacted\]"/);
  assert.match(text, /"key":"\[redacted\]"/);
  assert.match(text, /"model":"gpt"/);
  assert.match(text, /"error":\{"name":"Error","message":"boom","stack":"[^"]+"/);
  assert.match(text, /"at":"1970-01-01T00:00:00.000Z"/); // a Date keeps its JSON shape
  assert.equal(input.apiKey, "sk-live-1"); // the value it was given is untouched
});

test("redaction covers the header names the AI code actually sends", () => {
  const input = {
    headers: { "x-api-key": "sk-ant-1", "X-Api-Key": "sk-ant-2", "anthropic-version": "2023-06-01" },
    token: "t",
    access_token: "a",
    refreshToken: "r",
    client_secret: "s",
    password: "p",
  };
  const text = JSON.stringify(redact(input));
  assert.equal(text.includes("sk-ant"), false);
  assert.equal(text.includes('"t"'), false);
  assert.match(text, /"x-api-key":"\[redacted\]"/);
  assert.match(text, /"X-Api-Key":"\[redacted\]"/);
  assert.match(text, /"token":"\[redacted\]"/);
  assert.match(text, /"access_token":"\[redacted\]"/);
  assert.match(text, /"refreshToken":"\[redacted\]"/);
  assert.match(text, /"client_secret":"\[redacted\]"/);
  assert.match(text, /"password":"\[redacted\]"/);
  assert.match(text, /"anthropic-version":"2023-06-01"/); // a header that is not a secret stays
});

test("a key value is scrubbed wherever it sits in a string", () => {
  assert.equal(scrub("anthropic 401 for sk-ant-api03-AbC123xyz_9"), "anthropic 401 for [redacted]");
  assert.equal(scrub("sent Bearer eyJhbGciOiJIUzI1NiJ9.abc.def"), "sent [redacted]");
  assert.equal(scrub("risk-assessment and task-management are fine"), "risk-assessment and task-management are fine");
  // A message is not `data`: the line formatter has to scrub it too.
  assert.equal(logLine({ t: "T", lvl: "error", scope: "ai", msg: "rejected sk-ant-api03-AbC123xyz_9" }),
    '{"t":"T","lvl":"error","scope":"ai","msg":"rejected [redacted]"}');
  assert.match(JSON.stringify(redact(new Error("bad key sk-ant-api03-AbC123xyz_9"))), /"message":"bad key \[redacted\]"/);
});

test("redaction marks a cycle instead of looping", () => {
  const value: Record<string, unknown> = { key: "k" };
  value.self = value;
  assert.equal(JSON.stringify(redact(value)), '{"key":"[redacted]","self":"[circular]"}');
});

test("a value shared by two fields is written twice, not marked circular", () => {
  const shared = { apiKey: "k", model: "m" };
  assert.equal(JSON.stringify(redact({ a: shared, b: shared })),
    '{"a":{"apiKey":"[redacted]","model":"m"},"b":{"apiKey":"[redacted]","model":"m"}}');
});

test("a line is plain JSON with the fields it was given", () => {
  assert.equal(logLine({ t: "T", lvl: "warn", scope: "judge", msg: "no answer" }), '{"t":"T","lvl":"warn","scope":"judge","msg":"no answer"}');
  assert.equal(logLine({ t: "T", ms: 12, seq: 3, type: "turn", data: { who: "learner" } }),
    '{"t":"T","ms":12,"seq":3,"type":"turn","data":{"who":"learner"}}');
});

test("an oversized payload is dropped for its byte count and the header survives", () => {
  const line = logLine({ t: "2026-12-13T10:00:00.000Z", lvl: "info", scope: "ai", msg: "prompt", data: { system: "x".repeat(LOG_LINE_MAX) } });
  assert.ok(new TextEncoder().encode(line).length <= LOG_LINE_MAX, "line stayed under the cap");
  assert.equal(line.includes("\n"), false);
  const parsed = JSON.parse(line) as { t: string; lvl: string; scope: string; msg: string; data?: unknown; truncated: number };
  assert.equal(parsed.scope, "ai");
  assert.equal(parsed.msg, "prompt");
  assert.equal(parsed.data, undefined);
  assert.ok(parsed.truncated > LOG_LINE_MAX);
});

test("a line that cannot be serialized still comes back as JSON", () => {
  const value: Record<string, unknown> = { t: "T" };
  value.self = value;
  assert.equal(logLine(value), '{"t":"T","unserializable":true}');
});

test("the app log always reaches the console, and stays off before developer mode is on", () => {
  const seen: unknown[][] = [];
  const saved = console.info;
  console.info = (...args: unknown[]) => { seen.push(args); };
  try {
    log.info("ai", "hello", { n: 1 });
    log.info("ai", "no data");
  } finally {
    console.info = saved;
  }
  assert.deepEqual(seen, [["[ai] hello", { n: 1 }], ["[ai] no data"]]);
  assert.equal(devModeOn(), false);
});

test("a prompt's system text hashes to a short, stable, repeatable id", () => {
  assert.equal(hashText("hello"), "4f9f2cab"); // FNV-1a 32: the value must survive a refactor
  assert.equal(hashText("hello"), hashText("hello"));
  assert.equal(hashText(""), "811c9dc5");
  assert.match(hashText("sys A"), /^[0-9a-f]{8}$/);
  assert.notEqual(hashText("sys A"), hashText("sys B"));
});

const trace = (system: string, rest: Partial<Trace> = {}): Trace => ({
  feature: "tutor", provider: "openai", model: "gpt-4o-mini", system, prompt: "learner: hi", raw: '{"say":"hello"}',
  usage: { inputTokens: 120, outputTokens: 8 }, ms: 640, ok: true, ...rest,
});

test("a prompt line carries what the call was and what it got back", () => {
  const { data, systemHash } = promptData(trace("S"));
  assert.deepEqual(data, {
    feature: "tutor", provider: "openai", model: "gpt-4o-mini", ms: 640, ok: true, systemHash,
    system: "S", prompt: "learner: hi", raw: '{"say":"hello"}', usage: { inputTokens: 120, outputTokens: 8 }, error: undefined,
  });
  const failed = promptData(trace("S", { ok: false, raw: undefined, error: new Error("timeout") })).data;
  assert.equal(failed.ok, false);
  assert.equal("system" in failed, true); // no previous hash: still written in full
  assert.equal(failed.raw, undefined);
  assert.equal((failed.error as Error).message, "timeout");
});

test("the system prompt is written in full once, then by hash, and again only when it changes", () => {
  const first = promptData(trace("sys A"));
  assert.equal(first.data.system, "sys A");
  const second = promptData(trace("sys A"), first.systemHash); // the turn's next call, same character and schema
  assert.equal("system" in second.data, false);
  assert.equal(second.data.systemHash, first.systemHash);
  const changed = promptData(trace("sys B"), second.systemHash); // a new character, or a changed schema
  assert.equal(changed.data.system, "sys B");
  assert.notEqual(changed.systemHash, second.systemHash);
});
