// Developer log browser (#232), the reading side: one JSONL line becomes the row the sheet shows.
// The writer is src/devlog.ts (which also owns the file names and the line cap); the sheet is src/screens/DevLogs.tsx.
// Pure on purpose: src/logView.test.ts runs it in node without Tauri or a database.

/** One file in `<dataDir>/logs/` as `log_list` returns it (the field names are the Rust side's contract). */
export type LogFile = { name: string; size: number; modified_ms: number };

/** One event as the viewer shows it: when, what kind, who, and the readable text (the whole line stays in `raw`). */
export type LogRow = { at: Date | null; type: string; who: string; text: string; raw: string };

/** `log_read` prefixes its tail with this marker when the file is bigger than its cap; it is a notice, not an event. */
export type Truncated = { size: number; shown: number };

/** A whole file: every event in order, plus the marker line if the read was capped. */
export type ParsedLog = { rows: LogRow[]; truncated: Truncated | null };

/** How many events the viewer renders: a 5 MB file can hold tens of thousands, and none of them need to be on screen. */
export const MAX_ROWS = 500;

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");

/** The data fields that carry the readable part of an event, in the order steps 4–5 write them: a talk's `turn`,
 *  `reply`, `prompt` (then its `raw` reply) and `slow` (then the filler it played). */
const TEXT_FIELDS = ["text", "say", "prompt", "raw", "filler", "msg", "message", "summary", "translation", "error"];

function dateOf(v: unknown): Date | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const objectOf = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A talk log's first line says what the call was made with, in one line, so the header is not blank. */
function startSummary(e: Record<string, unknown>): string {
  const provider = [str(e.provider), str(e.model)].filter(Boolean).join(" ");
  return [str(e.source), str(e.character), provider].filter(Boolean).join(" · ");
}

function rowOf(e: Record<string, unknown>, raw: string): LogRow {
  const data = objectOf(e.data);
  // App log lines carry `lvl`/`scope`/`msg`; talk events carry `type` and `data`.
  const type = str(e.type) || str(e.lvl);
  const who = str(e.who) || str(data.who) || str(e.scope);
  const text = TEXT_FIELDS.map((k) => str(data[k]) || str(e[k])).find(Boolean) ?? "";
  return { at: dateOf(e.t), type, who, text: text || (type === "start" ? startSummary(e) : ""), raw };
}

/** Splits a `log_read` result into rows. A line that is not JSON is shown as it is; a truncation marker is a notice. */
export function parseLogText(text: string): ParsedLog {
  const rows: LogRow[] = [];
  let truncated: Truncated | null = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let entry: Record<string, unknown>;
    try {
      entry = objectOf(JSON.parse(line));
    } catch {
      rows.push({ at: null, type: "", who: "", text: line, raw: line }); // a half-written line at a crash, or a foreign file
      continue;
    }
    if (entry.type === "truncated") {
      truncated = { size: Number(entry.size) || 0, shown: Number(entry.shown) || 0 };
      continue;
    }
    rows.push(rowOf(entry, line));
  }
  return { rows, truncated };
}

/** Bytes as the reader's units: "512B", "3.5kB", "2.5MB" (narrow: the sheet is one line per file). */
export function fileSize(bytes: number, locale: string) {
  const [value, unit] = bytes < 1024 ? [bytes, "byte"] : bytes < 1024 * 1024 ? [bytes / 1024, "kilobyte"] : [bytes / (1024 * 1024), "megabyte"];
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow", maximumFractionDigits: 1 }).format(value);
}

/** `talk/2026-12-12_0905_tutor_3f2a9c1e.jsonl` → `2026-12-12_0905_tutor_3f2a9c1e.jsonl`; the tab already says the folder. */
export const baseName = (name: string) => name.slice(name.lastIndexOf("/") + 1);
