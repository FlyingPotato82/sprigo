// Dev-only floating state panel (browser preview, lazily imported by src/main.tsx behind DEV && !isTauri && !isWeb).
// Panel labels are intentionally hard-coded English: dev-only copy must not add keys to src/locales.
import { useEffect, useState } from "react";
import i18n, { languages } from "../../i18n";
import { useApp } from "../../store";
import { SLOW_DELAY_MS, getNetBehavior, setNetBehavior, type NetBehavior, type NetMode } from "../netShim";
import { GROUPS, SCENARIOS } from "../registry";
import { SCENARIO_NONE, devScenarioSuffix, readDevPanel, readScenario } from "../scenario";
import "./devPanel.css";

declare global {
  interface Window {
    /** Dev-only console handle: window.sprigoDev.open() / close() / toggle(). */
    sprigoDev?: { open(): void; close(): void; toggle(): void };
  }
}

function scenarioUrl(slug: string) {
  // Keeps the hash route and any other query param (e.g. ?devpanel=1) intact.
  const url = new URL(location.href);
  url.searchParams.set("scenario", slug);
  return url.toString();
}

function NumField({ label, value, min = 0, onChange }: { label: string; value: number; min?: number; onChange: (n: number) => void }) {
  return (
    <label className="dev-panel-field">
      <span>{label}</span>
      <input type="number" min={min} value={value} onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.max(min, Math.round(n)));
        }} />
    </label>
  );
}

function useNextStep() {
  const { course, enrollment, done } = useApp();
  if (!course || !enrollment) return null;
  return course.levels[enrollment.level]?.units.flatMap((u) => u.steps).find((s) => !done.has(s.id))?.id ?? null;
}

export default function DevPanel() {
  const [open, setOpen] = useState(() => readDevPanel());
  const current = readScenario();
  const { s, setS, profile, lessonId, startLesson, endLesson, theme, setTheme, updateProfile } = useApp();
  const nextStep = useNextStep();
  const [net, setNet] = useState<NetBehavior>(() => getNetBehavior());
  const [lang, setLang] = useState(() => i18n.resolvedLanguage ?? i18n.language);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        // Capture phase + stopPropagation: closes the panel without also closing a lesson or sheet underneath it.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        return;
      }
      if (e.repeat || !(e.metaKey || e.ctrlKey || e.altKey) || !e.shiftKey) return;
      if (e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  useEffect(() => {
    const api = {
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen((o) => !o),
    };
    window.sprigoDev = api;
    return () => { if (window.sprigoDev === api) delete window.sprigoDev; };
  }, []);

  const go = (slug: string) => { location.href = scenarioUrl(slug); };
  const reset = () => {
    localStorage.removeItem("sprigo.devdb" + devScenarioSuffix());
    location.reload();
  };
  const clearAll = () => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("sprigo.devdb:")) localStorage.removeItem(key);
    location.reload();
  };
  const updateNet = (patch: Partial<NetBehavior>) => {
    const next = { ...net, ...patch };
    setNet(next);
    setNetBehavior(next);
  };
  const changeLang = (code: string) => {
    setLang(code);
    void i18n.changeLanguage(code);
    if (profile) void updateProfile({ ui_lang: code });
  };

  if (!open) return null;

  return (
    <aside id="dev-panel" className="dev-panel" aria-label="Dev states">
      <header className="dev-panel-head">
        <div>
          <strong className="dev-panel-title">Dev states</strong>
          <div className="dev-panel-current">DB: {current ? `sprigo.devdb:${current}` : "sprigo.devdb"} · Cmd/Ctrl/Alt+Shift+D · Esc closes</div>
        </div>
        <button type="button" className="dev-panel-close" onClick={() => setOpen(false)} aria-label="Close panel">×</button>
      </header>
      <div className="dev-panel-body">
        <div className="dev-panel-actions">
          <button type="button" className="dev-panel-btn" disabled={!current} onClick={reset}
            title={current ? "Remove this scenario's DB and reload (reseeds)" : "Pick a scenario first"}>
            Reset scenario
          </button>
          <button type="button" className="dev-panel-btn danger" onClick={clearAll}
            title="Remove every scenario DB (sprigo.devdb:*) and reload">
            Clear all
          </button>
        </div>

        {profile ? (
          <>
            <section className="dev-panel-section" aria-label="Live progress and drops">
              <h3 className="dev-panel-group-title">Progress / drops (live)</h3>
              <div className="dev-panel-grid">
                <NumField label="hearts" value={s.hearts} onChange={(hearts) => setS((x) => ({ ...x, hearts }))} />
                <NumField label="maxHearts" value={s.maxHearts} min={1} onChange={(maxHearts) => setS((x) => ({ ...x, maxHearts }))} />
                <NumField label="gems" value={s.gems} onChange={(gems) => setS((x) => ({ ...x, gems }))} />
                <NumField label="chests" value={s.chests} onChange={(chests) => setS((x) => ({ ...x, chests }))} />
                <NumField label="legendTickets" value={s.legendTickets} onChange={(legendTickets) => setS((x) => ({ ...x, legendTickets }))} />
                <NumField label="streak" value={s.streak} onChange={(streak) => setS((x) => ({ ...x, streak }))} />
                <NumField label="bestStreak" value={s.bestStreak} onChange={(bestStreak) => setS((x) => ({ ...x, bestStreak }))} />
                <NumField label="bestDayXp" value={s.bestDayXp} onChange={(bestDayXp) => setS((x) => ({ ...x, bestDayXp }))} />
              </div>
              <label className="dev-panel-check">
                <input type="checkbox" checked={s.heartsOn} onChange={(e) => setS((x) => ({ ...x, heartsOn: e.target.checked }))} />
                drops on (heartsOn)
              </label>
            </section>

            <section className="dev-panel-section" aria-label="Course actions">
              <h3 className="dev-panel-group-title">Course</h3>
              <div className="dev-panel-actions">
                <button type="button" className="dev-panel-btn" disabled={!nextStep} onClick={() => nextStep && startLesson(nextStep)}
                  title={nextStep ?? "No next step"}>
                  Start next step
                </button>
                {lessonId && <button type="button" className="dev-panel-btn danger" onClick={endLesson}>End lesson</button>}
              </div>
              {nextStep && <div className="dev-panel-current">next: {nextStep}</div>}
            </section>
          </>
        ) : (
          <div className="dev-panel-current">Sign in to a profile to use live toggles.</div>
        )}

        <section className="dev-panel-section" aria-label="Language and appearance">
          <h3 className="dev-panel-group-title">Language &amp; appearance (live)</h3>
          <label className="dev-panel-field">
            <span>UI language</span>
            <select value={lang} onChange={(e) => changeLang(e.target.value)}>
              {languages.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.code})</option>)}
            </select>
          </label>
          <div className="dev-panel-field">
            <span>Theme</span>
            <div className="dev-panel-actions" role="group" aria-label="Theme">
              {(["system", "light", "dark"] as const).map((t) => (
                <button key={t} type="button" className={`dev-panel-btn${theme === t ? " on" : ""}`}
                  aria-pressed={theme === t} onClick={() => setTheme(t)}>{t}</button>
              ))}
            </div>
          </div>
          <div className="dev-panel-field">
            <span>Text size (zoom)</span>
            <div className="dev-panel-actions" role="group" aria-label="Text size">
              {[1, 1.15, 1.3].map((f) => (
                <button key={f} type="button" className={`dev-panel-btn${s.textSize === f ? " on" : ""}`} disabled={!profile}
                  aria-pressed={s.textSize === f} onClick={() => setS((x) => ({ ...x, textSize: f }))}>{Math.round(f * 100)}%</button>
              ))}
            </div>
          </div>
          <div className="dev-panel-grid">
            {([["readableFont", "Readable font"], ["highContrast", "High contrast"], ["reduceMotion", "Reduce motion"], ["soundOn", "Sound"]] as const).map(([key, label]) => (
              <label key={key} className="dev-panel-check">
                <input type="checkbox" checked={s[key]} disabled={!profile}
                  onChange={(e) => setS((x) => ({ ...x, [key]: e.target.checked }))} />
                {label}
              </label>
            ))}
          </div>
        </section>

        <section className="dev-panel-section" aria-label="Network shim">
          <h3 className="dev-panel-group-title">Network shim (live)</h3>
          {current ? (
            <>
              <div className="dev-panel-actions" role="group" aria-label="Network mode">
                {(["ok", "error", "slow", "offline"] as NetMode[]).map((mode) => (
                  <button key={mode} type="button" className={`dev-panel-btn${net.mode === mode ? " on" : ""}`}
                    aria-pressed={net.mode === mode} onClick={() => updateNet({ mode })}>{mode}</button>
                ))}
              </div>
              {net.mode === "slow" && <NumField label="delay ms" value={net.delayMs ?? SLOW_DELAY_MS} onChange={(delayMs) => updateNet({ delayMs })} />}
            </>
          ) : <div className="dev-panel-current">Pick a scenario to enable the fetch shim.</div>}
        </section>

        <button type="button" className={`dev-panel-item ${current === null ? "is-current" : ""}`}
          onClick={() => go(SCENARIO_NONE)} aria-current={current === null ? "true" : undefined}>
          <span className="dev-panel-item-text">
            <span className="dev-panel-item-label">Default dev DB</span>
            <span className="dev-panel-item-hint">No scenario · sprigo.devdb</span>
          </span>
          <span className="dev-panel-switch">{current === null ? "Current" : "Switch"}</span>
        </button>
        {GROUPS.map((g) => (
          <section key={g.id} className="dev-panel-group">
            <h3 className="dev-panel-group-title">{g.label}</h3>
            {SCENARIOS.filter((s) => s.group === g.id).map((sc) => (
              <button key={sc.id} type="button" className={`dev-panel-item ${current === sc.id ? "is-current" : ""}`}
                onClick={() => go(sc.id)} aria-current={current === sc.id ? "true" : undefined} title={sc.id}>
                <span className="dev-panel-item-text">
                  <span className="dev-panel-item-label">{sc.label}</span>
                  <span className="dev-panel-item-hint">{sc.hint}</span>
                </span>
                <span className="dev-panel-switch">{current === sc.id ? "Current" : "Switch"}</span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </aside>
  );
}
