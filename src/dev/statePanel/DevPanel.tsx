// Dev-only floating state panel (browser preview, lazily imported by src/main.tsx behind import.meta.env.DEV && !isTauri).
// Panel labels are intentionally hard-coded English: dev-only copy must not add keys to src/locales.
import { useEffect, useState } from "react";
import { GROUPS, SCENARIOS } from "../registry";
import { SCENARIO_NONE, readScenario } from "../scenario";
import "./devPanel.css";

function scenarioUrl(slug: string) {
  const url = new URL(location.href);
  url.searchParams.set("scenario", slug);
  return url.toString();
}

export default function DevPanel() {
  const [open, setOpen] = useState(false);
  const current = readScenario();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      if (e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (slug: string) => { location.href = scenarioUrl(slug); };

  return (
    <>
      <button type="button" className="dev-panel-toggle" onClick={() => setOpen((o) => !o)}
        aria-expanded={open} aria-controls="dev-panel" title="Dev states (Cmd/Ctrl+Shift+D)">
        Dev
      </button>
      {open && (
        <aside id="dev-panel" className="dev-panel" aria-label="Dev states">
          <header className="dev-panel-head">
            <div>
              <strong className="dev-panel-title">Dev states</strong>
              <div className="dev-panel-current">DB: {current ? `sprigo.devdb:${current}` : "sprigo.devdb"}</div>
            </div>
            <button type="button" className="dev-panel-close" onClick={() => setOpen(false)} aria-label="Close panel">×</button>
          </header>
          <div className="dev-panel-body">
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
                {SCENARIOS.filter((s) => s.group === g.id).map((s) => (
                  <button key={s.id} type="button" className={`dev-panel-item ${current === s.id ? "is-current" : ""}`}
                    onClick={() => go(s.id)} aria-current={current === s.id ? "true" : undefined} title={s.id}>
                    <span className="dev-panel-item-text">
                      <span className="dev-panel-item-label">{s.label}</span>
                      <span className="dev-panel-item-hint">{s.hint}</span>
                    </span>
                    <span className="dev-panel-switch">{current === s.id ? "Current" : "Switch"}</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </aside>
      )}
    </>
  );
}
