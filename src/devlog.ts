// Developer logs (#232): a developer-only JSONL trail under `<dataDir>/logs/`, so a live call or a chat can be
// reconstructed afterwards (who said what and when, where the time went) and a console line survives the session.
// Desktop only: in the web preview and on the phone every write here is skipped, `console` still gets everything.
// Writes are buffered and flushed in batches, so a live call never waits for the disk; a failed write drops its
// batch instead of retrying. The database and Tauri modules are imported lazily so src/devlog.test.ts runs in node
// without them. Plan: docs/superpowers/plans/2026-12-12-dev-logs.md.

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
const DEV_MODE = "dev.mode";
/** A line never grows past this. A payload that does (a prompt, a transcript) is dropped, not written. */
export const LOG_LINE_MAX = 32 * 1024;
/** Talk and app files are removed after this long; the UI names the same window. */
export const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
/** A live call or a chat keeps flushing while it runs, so a crash loses at most this much. */
const FLUSH_MS = 3_000;
/** How long a closing window waits for the last flush before it goes anyway. */
const CLOSE_WAIT_MS = 500;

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

const SECRET = /^(key|api[-_]?key|authorization)$/i;

/** A copy of `data` that is safe to write: an `Error` becomes `{ name, message, stack }`, a cycle is marked, and
 *  any `key`, `apiKey` or `authorization` field is replaced at every depth. Never mutates the value it is given. */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (value instanceof Date) return value; // JSON.stringify already writes the ISO string
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]"; // only the path being walked, so a shared value is still written
  seen.add(value);
  const out: unknown = Array.isArray(value)
    ? value.map((v) => redact(v, seen))
    : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET.test(k) ? "[redacted]" : redact(v, seen)]));
  seen.delete(value);
  return out;
}

/** One JSONL line, at most `max` bytes of UTF-8, always one line. An oversized `data` is dropped for its byte
 *  count, so the header (time, level, scope, message) survives and the loss is visible in the file. Never throws. */
export function logLine(entry: LogEntry, max = LOG_LINE_MAX): string {
  try {
    const full = JSON.stringify(entry);
    const size = encoder.encode(full).length;
    if (size <= max) return full;
    const head = JSON.stringify({ ...entry, data: undefined, truncated: size });
    if (encoder.encode(head).length <= max) return head;
    const short = JSON.stringify({ ...entry, data: undefined, truncated: size, msg: typeof entry.msg === "string" ? entry.msg.slice(0, 512) : undefined });
    return encoder.encode(short).length <= max ? short : JSON.stringify({ t: entry.t, truncated: size });
  } catch {
    return JSON.stringify({ t: entry.t, unserializable: true }); // a cycle or a throwing getter in `data`
  }
}

// ---- State ----

/** Developer mode is on; nothing is queued or swept while it is off. */
let enabled = false;
/** Queued lines per file, in order. A flush takes the map's arrays and clears the map, so later lines start fresh. */
const queue = new Map<string, string[]>();
let timer: ReturnType<typeof setInterval> | undefined;
/** Serialises flushes, so `close` never interleaves with the 3 s timer. */
let tail: Promise<void> = Promise.resolve();
let warned = false;
let dirPromise: Promise<string> | null = null;
let unloadWatched = false;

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
  enqueue(name, { t: new Date().toISOString(), ms: 0, seq: seq++, type: "start", talkId, ...meta });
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
  enabled = (await getSetting(DEV_MODE)) === "1";
  if (!enabled) return;
  watchUnload();
  await sweepLogs();
}

/** Turns developer mode on or off (step 3's toggle). What got persisted is what counts: a failed write leaves it off. */
export async function setDevMode(on: boolean): Promise<void> {
  const { isTauri, setSetting } = await import("./db");
  const want = on && isTauri;
  await setSetting(DEV_MODE, want ? "1" : null);
  enabled = want;
  if (enabled) watchUnload();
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
  tail = run;
  return run;
}

async function writeBatch() {
  if (!queue.size) return;
  const batch = [...queue];
  queue.clear();
  if (timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
  let dir: string;
  try {
    dir = await dataDir();
  } catch (e) {
    warnOnce(e); // the data folder is unreachable; the whole batch goes with it
    return;
  }
  for (const [name, lines] of batch) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("log_append", { dir, name, text: lines.join("") });
    } catch (e) {
      warnOnce(e); // one file failed: its batch is dropped, the other files still get theirs
    }
  }
}

function enqueue(name: string, entry: LogEntry) {
  const lines = queue.get(name) ?? [];
  lines.push(logLine(entry) + "\n");
  queue.set(name, lines);
  timer ??= setInterval(() => void flush(), FLUSH_MS);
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

/** Writes the queue when the window hides or closes: a timer that never fires would lose the last lines. */
function watchUnload() {
  if (unloadWatched) return;
  unloadWatched = true;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }
  if (typeof window !== "undefined") window.addEventListener("pagehide", () => void flush());
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(async (event) => {
      // Nothing buffered means the window closes as it always did. Otherwise the wait is capped, so a stuck folder
      // cannot hold the window open.
      if (!queue.size) return;
      event.preventDefault();
      try {
        await Promise.race([flush(), new Promise<void>((r) => setTimeout(r, CLOSE_WAIT_MS))]);
      } finally {
        await getCurrentWindow().destroy();
      }
    }))
    .catch(() => {});
}
