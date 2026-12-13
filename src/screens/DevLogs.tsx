// Developer log browser (#232, step 3): the files under `<dataDir>/logs/`, one event per row, and the folder itself.
// Read-only but for Delete all; the writer is src/devlog.ts, the row view model src/logView.ts. Desktop only: the
// switch that opens this sheet is hidden on the web build, where nothing writes logs.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { useApp } from "../store";
import { dataLocation, inDir } from "../datadir";
import { baseName, fileSize, MAX_ROWS, parseLogText, type LogFile } from "../logView";
import { Icon } from "../icons";

const gap = (g: string) => ({ "--od-gap": g }) as React.CSSProperties;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `log_*` commands all take the data folder; the relative file name does the rest (see src-tauri/src/data.rs). */
async function call<T>(cmd: string, args: Record<string, unknown> = {}) {
  const { dataDir } = await dataLocation();
  return invoke<T>(cmd, { dir: dataDir, ...args });
}
const listLogs = () => call<LogFile[]>("log_list");
const readLog = (name: string) => call<string>("log_read", { name });
const removeLogs = (names: string[]) => call<void>("log_remove", { names });

type Tab = "talk" | "app";
type Opened = { name: string; text: string };

/** The sheet behind the log icon: talk and app files, one event per row, the folder, copy and Delete all. */
export function DevLogsSheet() {
  const { t, i18n } = useTranslation();
  const { closeSheet, toast } = useApp();
  const lang = i18n.resolvedLanguage ?? "en";
  const [files, setFiles] = useState<LogFile[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("talk");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [ask, setAsk] = useState(false); // the Delete all confirmation
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    try { setFiles(await listLogs()); setError(""); }
    catch (e) { setFiles([]); setError(msg(e)); }
  };
  useEffect(() => { void reload(); }, []);

  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format;
  const stamp = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format;
  const parsed = useMemo(() => (opened ? parseLogText(opened.text) : null), [opened]);

  const open = async (name: string) => {
    setBusy(true);
    try { setOpened({ name, text: await readLog(name) }); }
    catch (e) { toast(t("devLogs.failed", { error: msg(e) })); }
    finally { setBusy(false); }
  };
  const reveal = async () => {
    try {
      const { dataDir } = await dataLocation();
      await (await import("@tauri-apps/plugin-opener")).revealItemInDir(inDir(dataDir, "logs"));
    } catch (e) { toast(t("devLogs.failed", { error: msg(e) })); }
  };
  const copy = async () => {
    if (!opened) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(opened.text);
      toast(t("devLogs.copied"));
    } catch { toast(t("devLogs.copyFailed")); }
  };
  const removeAll = async () => {
    setBusy(true);
    try {
      // A fresh read, not the list the sheet opened with: a call that wrote a file since then is deleted too.
      const names = (await listLogs()).map((f) => f.name);
      await removeLogs(names);
      setAsk(false);
      setOpened(null);
      await reload();
      toast(t("devLogs.deleted"));
    } catch (e) { toast(t("devLogs.failed", { error: msg(e) })); }
    finally { setBusy(false); }
  };

  const sheet = { ...gap("var(--s-4)"), textAlign: "left" } as React.CSSProperties;
  const cancel = <button className="btn btn-ghost btn-block" disabled={busy} onClick={() => setAsk(false)}>{t("sheet.cancel")}</button>;

  if (ask) return (
    <div className="od-stack sheet-wide" style={sheet}>
      <h3 className="od-center">{t("devLogs.deleteAll")}</h3>
      <p className="small">{t("devLogs.deleteConfirm")}</p>
      <button className="btn btn-danger btn-block" disabled={busy} onClick={() => void removeAll()}>{t("devLogs.deleteAll")}</button>
      {cancel}
    </div>
  );

  if (opened && parsed) {
    // A 5 MB file can hold tens of thousands of events; the newest ones are what a problem is read from.
    const rows = parsed.rows.slice(-MAX_ROWS);
    return (
      <div className="od-stack sheet-wide" style={sheet}>
        <h3 className="od-anywhere">{baseName(opened.name)}</h3>
        {parsed.truncated && (
          <p className="small" role="note" style={{ color: "var(--orange)", margin: 0 }}>
            {t("devLogs.truncated", { shown: fileSize(parsed.truncated.shown, lang), size: fileSize(parsed.truncated.size, lang) })}
          </p>
        )}
        {parsed.rows.length > MAX_ROWS && <p className="muted small" style={{ margin: 0 }}>{t("devLogs.capped", { events: MAX_ROWS.toLocaleString(lang) })}</p>}
        {rows.length === 0
          ? <p className="muted small">{t("devLogs.emptyFile")}</p>
          : <div className="od-stack" style={gap("var(--s-4)")}>
              {rows.map((r, i) => (
                <div key={i} className="od-stack" style={gap("2px")}>
                  <div className="od-row" style={{ ...gap("var(--s-2)"), flexWrap: "wrap" }}>
                    <span className="muted small">{r.at ? time(r.at) : "—"}</span>
                    {r.type && <b className="small">{r.type}</b>}
                    {r.who && <span className="muted small">{r.who}</span>}
                  </div>
                  {r.text && <span className="small od-anywhere">{r.text}</span>}
                  <details>
                    <summary className="muted small">{t("devLogs.raw")}</summary>
                    <pre className="small od-anywhere" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.raw}</pre>
                  </details>
                </div>
              ))}
            </div>}
        <div className="od-stack sheet-actions" style={gap("var(--s-3)")}>
          <div className="od-row" style={gap("var(--s-3)")}>
            <button className="btn btn-ghost od-fill" disabled={busy} onClick={() => void reveal()}>{t("devLogs.openFolder")}</button>
            <button className="btn btn-ghost od-fill" disabled={busy} onClick={() => void copy()}>{t("devLogs.copy")}</button>
          </div>
          <button className="btn btn-danger btn-block" disabled={busy} onClick={() => setAsk(true)}>{t("devLogs.deleteAll")}</button>
          <button className="btn btn-ghost btn-block" onClick={() => setOpened(null)}>{t("devLogs.back")}</button>
        </div>
      </div>
    );
  }

  const shown = (files ?? []).filter((f) => f.name.startsWith(`${tab}/`));
  return (
    <div className="od-stack sheet-wide" style={sheet}>
      <h3>{t("devLogs.title")}</h3>
      <div className="seg" role="radiogroup" aria-label={t("devLogs.title")}>
        {(["talk", "app"] as Tab[]).map((k) => (
          <button key={k} role="radio" aria-checked={tab === k} className={`btn ${tab === k ? "btn-blue" : "btn-ghost"}`} onClick={() => setTab(k)}>
            {t(`devLogs.${k}`)}
          </button>
        ))}
      </div>
      {error && <p className="small od-anywhere" role="alert" style={{ color: "var(--red)", margin: 0 }}>{t("devLogs.failed", { error })}</p>}
      {files === null
        ? <p className="muted small" role="status">{t("devLogs.loading")}</p>
        : shown.length === 0
          ? <p className="muted small" style={{ margin: 0 }}>{t("devLogs.empty")}</p>
          : <div className="od-stack" style={gap("var(--s-3)")}>
              {shown.map((f) => (
                <button key={f.name} className="card row-item" disabled={busy} onClick={() => void open(f.name)}>
                  <Icon name="story" />
                  <span className="od-field od-fill">
                    <b className="od-anywhere small">{baseName(f.name)}</b>
                    <span className="muted small">{fileSize(f.size, lang)} · {stamp(new Date(f.modified_ms))}</span>
                  </span>
                </button>
              ))}
            </div>}
      <div className="od-stack sheet-actions" style={gap("var(--s-3)")}>
        <button className="btn btn-ghost btn-block" disabled={busy || !files?.length} onClick={() => void reveal()}>{t("devLogs.openFolder")}</button>
        <button className="btn btn-ghost btn-block" onClick={closeSheet}>{t("sheet.close")}</button>
      </div>
    </div>
  );
}
