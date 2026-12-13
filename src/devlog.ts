// Developer logs (#232): a developer-only JSONL trail under `<dataDir>/logs/`, so a live call or a chat can be
// reconstructed afterwards (who said what and when, where the time went) and a console line survives the session.
// Desktop only: in the web preview and on the phone every write here is skipped, `console` still gets everything.
// Writes are buffered and flushed in batches, so a live call never waits for the disk; a failed write drops its
// batch instead of retrying. The database and Tauri modules are imported lazily so src/devlog.test.ts runs in node
// without them. Plan: docs/superpowers/plans/2026-12-12-dev-logs.md.
import type { Trace } from "./ai";

export type Level = "info" | "warn" | "error";
export type TalkSource = "tutor" | "chat" | "rehearsal";

/** One JSONL line: every kind carries its ISO time, the rest is the event's own shape. */
export type LogEntry = { t: string } & Record<string, unknown>;

/** What a talk log says about itself on its first line (step 4 fills it from the call sites). */
export type TalkMeta = {
  source: TalkSource;
  character?: string;
  course?: string;
  level?: string;
  native?: string;
  provider?: string;
  model?: string;
  appVersion?: string;
};

/** A talk's log: `event` adds one line, `close` writes what is queued. Both are safe to call after `close`. */
export type TalkLog = { event(type: string, data?: unknown): void; close(): void };

/** Device setting behind the hidden developer toggle: `"1"` when it is on. */
export const DEV_MODE = "dev.mode";
/** A line never grows past this. A payload that does (a prompt, a transcript) is dropped, not written. */
export const LOG_LINE_MAX = 32 * 1024;
/** Talk and app files are removed after this long; the UI names the same window. */
export const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
/** A live call or a chat keeps flushing while it runs, so a crash loses at most this much. */
const FLUSH_MS = 3_000;

// ---- Pure parts (tested by src/devlog.test.ts) ----

const encoder = new TextEncoder();
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** `app/2026-12-13.jsonl` by local date, like the streak day: one file per day, appended. */
export const appLogName = (now = new Date()) => `app/${day(now)}.jsonl`;

/** `talk/2026-12-12_0905_tutor_3f2a9c1e.jsonl`: date, local clock, source, first 8 characters of the talk id.
 *  The id is a UUID; anything outside the safe set is dropped so the name always passes the Rust side's checks. */
export function talkLogName(talkId: string, source: TalkSource, now = new Date()): string {
  const id = talkId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8) || "talk";
  const clock = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `talk/${day(now)}_${clock}_${source}_${id}.jsonl`;
}

/** Retention boundary: files modified before this epoch-ms instant are swept at startup. */
export const sweepCutoff = (now = Date.now()) => now - RETENTION_MS;

const SECRET_FIELDS = new Set(["key", "apikey", "authorization", "token", "accesstoken", "refreshtoken", "secret", "password"]);
const SECRET_WORDS = new Set(["key", "token", "secret", "password", "authorization"]);

/** A field name whose value is never written: `key`, `apiKey`, `x-api-key`, `Authorization`, `token`, `access_token`,
 *  `refreshToken`, `secret`, `password`, `client_secret`. Case and `-`/`_` separators do not matter, `x-` is
 *  ignored, and a secret word as the last part of a longer name counts (`aws_secret_access_key`). */
function secretField(name: string): boolean {
  const plain = name.toLowerCase().replace(/[-_\s]/g, "");
  if (SECRET_FIELDS.has(plain) || SECRET_FIELDS.has(plain.replace(/^x/, ""))) return true;
  const last = name.toLowerCase().split(/[-_\s]+/).pop() ?? "";
  return SECRET_WORDS.has(last); // not a suffix test: `monkey` and `keyboard` stay
}

/** A key pasted into a message is still a key: `sk-ant-…` anywhere, and a `Bearer …` token. */
const SECRET_VALUE = /\bsk-[A-Za-z0-9_-]{8,}|\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g;

/** Replaces key-shaped substrings in a string; text without one comes back unchanged. */
export const scrub = (text: string) => text.replace(SECRET_VALUE, "[redacted]");

/** A copy of `data` that is safe to write: an `Error` becomes `{ name, message, stack }`, a cycle is marked, any
 *  field named like a secret is replaced at every depth, and every remaining string is scrubbed of key values.
 *  Never mutates the value it is given. */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) return { name: value.name, message: scrub(value.message), stack: value.stack && scrub(value.stack) };
  if (value instanceof Date) return value; // JSON.stringify already writes the ISO string
  if (typeof value === "string") return scrub(value);
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]"; // only the path being walked, so a shared value is still written
  seen.add(value);
  const out: unknown = Array.isArray(value)
    ? value.map((v) => redact(v, seen))
    : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, secretField(k) ? "[redacted]" : redact(v, seen)]));
  seen.delete(value);
  return out;
}

/** One JSONL line, at most `max` bytes of UTF-8, always one line. An oversized `data` is dropped for its byte
 *  count, so the header (time, level, scope, message) survives and the loss is visible in the file. Never throws. */
export function logLine(entry: LogEntry, max = LOG_LINE_MAX): string {
  // The message is not `data`, so `redact` never sees it; a key quoted in it would otherwise reach the file.
  const line: LogEntry = typeof entry.msg === "string" ? { ...entry, msg: scrub(entry.msg) } : entry;
  try {
    const full = JSON.stringify(line);
    const size = encoder.encode(full).length;
    if (size <= max) return full;
    const head = JSON.stringify({ ...line, data: undefined, truncated: size });
    if (encoder.encode(head).length <= max) return head;
    const short = JSON.stringify({ ...line, data: undefined, truncated: size, msg: typeof line.msg === "string" ? line.msg.slice(0, 512) : undefined });
    return encoder.encode(short).length <= max ? short : JSON.stringify({ t: line.t, truncated: size });
  } catch {
    return JSON.stringify({ t: line.t, unserializable: true }); // a cycle or a throwing getter in `data`
  }
}

/** A short, stable hash of a prompt's text: a talk log writes the system prompt in full once and then only this
 *  (#232, step 4). Non-cryptographic on purpose: it only has to tell two prompts apart inside one file.
 *  FNV-1a, 32 bit, lower-case hex. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** What one `prompt` line holds: the call's feature, provider and timing, the prompt itself and the reply as the model
 *  wrote it. `system` is written in full the first time and whenever it changes (a new character, a new schema);
 *  otherwise the line carries only `systemHash`, so a turn costs a few dozen bytes instead of the whole prompt.
 *  `previousHash` is the hash of the last system prompt this talk wrote; the caller keeps the returned one. */
export function promptData(t: Trace, previousHash?: string): { data: Record<string, unknown>; systemHash: string } {
  const systemHash = hashText(t.system);
  return {
    systemHash,
    data: {
      feature: t.feature, provider: t.provider, model: t.model, ms: t.ms, ok: t.ok, systemHash,
      ...(systemHash === previousHash ? {} : { system: t.system }),
      prompt: t.prompt, raw: t.raw, usage: t.usage, error: t.error,
    },
  };
}

// ---- State ----

/** Developer mode is on; nothing is queued or swept while it is off. */
let enabled = false;
/** Bumped by every `setDevMode`, so a slow startup read cannot overwrite the toggle's newer decision. */
let generation = 0;
/** Queued lines per file, in order. A flush takes the map's arrays and clears the map, so later lines start fresh. */
const queue = new Map<string, string[]>();
let timer: ReturnType<typeof setInterval> | undefined;
/** Serialises flushes, so `close` never interleaves with the 3 s timer. Never rejects. */
let tail: Promise<void> = Promise.resolve();
let warned = false;
let dirPromise: Promise<string> | null = null;
let unloadWatched = false;
/** The running app's version for a talk's first line; read once when developer mode comes on. */
let appVersion: string | undefined, versionAsked = false;
/** Talks whose first line is already in their file: a StrictMode remount opens the same talk again, and the file
 *  must still begin with one `start`. One entry per call or chat in a session. */
const startedTalks = new Set<string>();

/** The toggle's current value (step 3 renders it); false until `startDevLogs` has read the setting. */
export const devModeOn = () => enabled;

// ---- App log ----

/** The app log: `console` always, the JSONL file only with developer mode on. Never throws. */
export const log = {
  info: (scope: string, msg: string, data?: unknown) => write("info", scope, msg, data),
  warn: (scope: string, msg: string, data?: unknown) => write("warn", scope, msg, data),
  error: (scope: string, msg: string, data?: unknown) => write("error", scope, msg, data),
};

function write(lvl: Level, scope: string, msg: string, data?: unknown) {
  const line = `[${scope}] ${msg}`;
  const rest = data === undefined ? [] : [data];
  if (lvl === "error") console.error(line, ...rest);
  else if (lvl === "warn") console.warn(line, ...rest);
  else console.info(line, ...rest);
  if (!enabled) return;
  enqueue(appLogName(), { t: new Date().toISOString(), lvl, scope, msg, ...(data === undefined ? {} : { data: safe(data) }) });
}

const safe = (data: unknown) => {
  try {
    return redact(data);
  } catch {
    return "[unserializable]";
  }
};

// ---- Talk log ----

const OFF: TalkLog = { event() {}, close() {} };

/** The log of one tutor call, chat or rehearsal. Events carry `ms` since the first line and a running `seq`, so a
 *  file reads back in order even when two lines share a timestamp. A closed log ignores later events. */
export function talkLog(talkId: string, meta: TalkMeta): TalkLog {
  if (!enabled) return OFF;
  const name = talkLogName(talkId, meta.source);
  const start = performance.now();
  let seq = 0;
  let closed = false;
  // First line: what was talked to, with what, in which app build (the caller fills what it knows).
  if (!startedTalks.has(talkId)) {
    startedTalks.add(talkId);
    enqueue(name, { t: new Date().toISOString(), ms: 0, seq: seq++, type: "start", talkId, ...meta, ...(appVersion ? { appVersion } : {}) });
  }
  return {
    event(type, data) {
      if (closed) return;
      const at = Math.round(performance.now() - start);
      enqueue(name, { t: new Date().toISOString(), ms: at, seq: seq++, type, ...(data === undefined ? {} : { data: safe(data) }) });
    },
    close() {
      if (closed) return;
      closed = true;
      void flush();
    },
  };
}

// ---- Startup, toggle and retention ----

/** Called once from `db.ts` after the database is open: reads the toggle, then sweeps files past retention. */
export async function startDevLogs(): Promise<void> {
  const { isTauri, getSetting } = await import("./db");
  if (!isTauri) return;
  const mine = generation;
  const on = (await getSetting(DEV_MODE)) === "1";
  // The toggle may have been clicked while the read was in flight; its decision is newer, so leave `enabled` alone.
  if (mine !== generation) return;
  enabled = on;
  if (!enabled) return;
  watchUnload();
  askVersion();
  await sweepLogs();
}

/** Turns developer mode on or off (step 3's toggle). What got persisted is what counts: a failed write leaves it off. */
export async function setDevMode(on: boolean): Promise<void> {
  const mine = ++generation;
  const { isTauri, setSetting } = await import("./db");
  const want = on && isTauri;
  await setSetting(DEV_MODE, want ? "1" : null);
  if (mine !== generation) return; // a newer toggle won while this one was writing
  enabled = want;
  if (enabled) { watchUnload(); askVersion(); }
  else stopQueue(); // nothing is written while it is off, including what was still waiting
}

/** Deletes talk and app files older than the retention window; returns how many went. */
export async function sweepLogs(): Promise<number> {
  if (!enabled) return 0;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<number>("log_sweep", { dir: await dataDir(), cutoffMs: sweepCutoff() });
}

// ---- Buffer ----

/** Writes everything queued, one `log_append` per file. A failed batch is dropped and reported once: never throws. */
export function flush(): Promise<void> {
  if (!queue.size) return tail;
  const run = tail.then(writeBatch);
  tail = run.catch(() => {}); // writeBatch catches its own failures; the chain itself must never stay rejected
  return tail;
}

async function writeBatch() {
  if (!queue.size) return;
  const batch = [...queue];
  queue.clear();
  stopTimer();
  try {
    const dir = await dataDir();
    const { invoke } = await import("@tauri-apps/api/core");
    for (const [name, lines] of batch) {
      try {
        await invoke("log_append", { dir, name, text: lines.join("") });
      } catch (e) {
        warnOnce(e); // one file failed: its batch is dropped, the other files still get theirs
      }
    }
  } catch (e) {
    warnOnce(e); // the data folder is unreachable or there is no Tauri bridge; the whole batch goes with it
  }
}

function enqueue(name: string, entry: LogEntry) {
  const lines = queue.get(name) ?? [];
  lines.push(logLine(entry) + "\n");
  queue.set(name, lines);
  timer ??= setInterval(() => void flush(), FLUSH_MS);
}

function stopTimer() {
  if (timer === undefined) return;
  clearInterval(timer);
  timer = undefined;
}

/** Developer mode went off: drop what is queued and stop the timer. */
function stopQueue() {
  queue.clear();
  stopTimer();
}

function warnOnce(error: unknown) {
  if (warned) return;
  warned = true;
  console.warn("[devlog] could not write the log files; the queued lines are dropped", error);
}

function dataDir(): Promise<string> {
  if (!dirPromise) {
    dirPromise = import("./datadir")
      .then((m) => m.dataLocation())
      .then((l) => l.dataDir)
      .catch((e) => {
        dirPromise = null; // a folder that came back later is worth another try, unlike a failed append
        throw e;
      });
  }
  return dirPromise;
}

/** Reads the app build once, for a talk log's first line. A talk that starts before it lands goes without it. */
function askVersion() {
  if (versionAsked) return;
  versionAsked = true;
  void import("@tauri-apps/api/app").then((a) => a.getVersion()).then((v) => (appVersion = v), () => {});
}

/** Writes the queue when the window hides or goes away: a timer that never fires would lose the last lines.
 *  Closing is Tauri's own window hook (src-tauri/src/lib.rs), which can hide the window instead of ending the app,
 *  so there is nothing to intercept here. */
function watchUnload() {
  if (unloadWatched) return;
  unloadWatched = true;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }
  if (typeof window !== "undefined") window.addEventListener("pagehide", () => void flush());
}
