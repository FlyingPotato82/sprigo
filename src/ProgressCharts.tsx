// Profile → Progress (#31): XP per day, words over time and speaking pace per week as plain SVG, one series each,
// plus accuracy per exercise type. Data: Stats.xpDays, Stats.accuracy, db.wordDays and db.speechWeeks.
// #224 adds the speaking level: scored turns → CEFR band (src/cefr.ts), shown as an estimate and a trend.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { lastDays, lastWeeks, runningTotal, today, type Graded, type Stats } from "./progress";
import { CEFR_LANGS, CEFR_MIN_TURNS, estimateCefr, type ScoredTurn } from "./cefr";
import type { Cefr } from "./course";

const W = 240, H = 120, L = 26, R = 6, T = 8, B = 18; // viewBox and plot padding
const PW = W - L - R, PH = H - T - B;

type Props = { title: string; summary: string; days: string[]; values: number[]; kind: "bar" | "line"; color: string; unit: string };

function Chart({ title, summary, days, values, kind, color, unit }: Props) {
  const { t, i18n } = useTranslation();
  const fmt = (d: string) => new Date(d + "T12:00").toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  const max = Math.max(1, ...values);
  const step = PW / days.length;
  const y = (v: number) => T + PH - (v / max) * PH;
  const x = (i: number) => L + step * i + step / 2;
  const label = (i: number) => `${fmt(days[i])}: ${values[i]} ${unit}`;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const last = values.length - 1;
  return (
    <figure className="card chart">
      <figcaption><b>{title}</b><span className="muted small">{summary}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
        <g className="chart-axis">
          <line x1={L} x2={W - R} y1={T + PH} y2={T + PH} />
          <line x1={L} x2={W - R} y1={T} y2={T} strokeDasharray="2 3" />
          <text x={L - 6} y={T + 4} textAnchor="end">{max}</text>
          <text x={L - 6} y={T + PH + 4} textAnchor="end">0</text>
          <text x={L} y={H - 4}>{fmt(days[0])}</text>
          <text x={W - R} y={H - 4} textAnchor="end">{fmt(days[last])}</text>
        </g>
        {kind === "bar"
          ? values.map((v, i) => v > 0 && <path key={i} fill={color} d={bar(x(i) - step / 2 + 1, step - 2, y(v), T + PH)} />)
          : <>
            <path d={`${line}L${x(last)},${T + PH}L${x(0)},${T + PH}Z`} fill={color} opacity={0.12} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
            <circle cx={x(last)} cy={y(values[last])} r={4} fill={color} stroke="var(--card)" strokeWidth={2} />
          </>}
        {/* Hover targets: one full-height column per day, wider than the mark. ponytail: native <title> tooltips */}
        {days.map((_, i) => <rect key={i} className="chart-hit" x={L + step * i} y={T} width={step} height={PH}><title>{label(i)}</title></rect>)}
      </svg>
      <details className="small muted">
        <summary>{t("progress.table")}</summary>
        <table className="chart-table"><tbody>
          {days.map((d, i) => <tr key={d}><td>{fmt(d)}</td><td>{values[i]} {unit}</td></tr>)}
        </tbody></table>
      </details>
    </figure>
  );
}

/** A bar from the baseline up to `top`, its top corners rounded 4px (data end only). */
function bar(x: number, w: number, top: number, base: number) {
  const r = Math.min(4, w / 2, base - top);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

const KINDS: Graded[] = ["choice", "bank", "input", "match", "speak"];

/** Share of right answers per exercise type; types never answered are left out. Bars are HTML: the labels are text anyway. */
function Accuracy({ acc }: { acc: Stats["accuracy"] }) {
  const { t } = useTranslation();
  const rows = KINDS.flatMap((k) => { const [right, total] = acc[k] ?? [0, 0]; return total ? [{ k, total, pct: Math.round((right / total) * 100) }] : []; });
  return (
    <figure className="card chart">
      <figcaption><b>{t("progress.accTitle")}</b><span className="muted small">{t("progress.accSummary")}</span></figcaption>
      {rows.length ? <ul className="acc-rows">
        {rows.map((r) => <li key={r.k} title={t("progress.accRow", { pct: r.pct, n: r.total })}>
          <span className="small">{t(`progress.kinds.${r.k}`)}</span>
          <span className="acc-track"><span style={{ width: `${r.pct}%` }} /></span>
          <b className="small">{r.pct}%</b>
        </li>)}
      </ul> : <p className="muted small">{t("progress.none")}</p>}
    </figure>
  );
}

/**
 * The speaking level (#224): a CEFR band from the newest scored turns of the current course, its trend, and a course
 * suggestion that is only ever text. Only the calibrated languages get an estimate; a thin or scattered sample shows
 * as a range, and "Not now" hides the suggestion for this profile, course and target.
 */
function Level({ rows, level, lang, profileId, enrollmentId }:
  { rows: ScoredTurn[]; level?: Cefr; lang?: string; profileId: number; enrollmentId?: number }) {
  const { t } = useTranslation();
  const supported = !!lang && (CEFR_LANGS as readonly string[]).includes(lang);
  const est = supported ? estimateCefr(rows, lang, level) : null;
  const suggestion = est?.suggestion;
  const dismissKey = suggestion ? `cefr-dismiss:${profileId}:${enrollmentId ?? "none"}:${suggestion.direction}:${suggestion.target}` : null;
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { setDismissed(dismissKey ? localStorage.getItem(dismissKey) === "1" : false); }, [dismissKey]);
  const dismiss = () => { if (dismissKey) localStorage.setItem(dismissKey, "1"); setDismissed(true); };
  return (
    <figure className="card chart">
      <figcaption>
        <b>{t("progress.levelTitle")}</b>
        {est && <span className="muted small">{t("progress.levelSummary", { n: est.n })}</span>}
      </figcaption>
      {!supported
        ? <p className="muted small" style={{ margin: 0 }}>{t("progress.levelUnsupported")}</p>
        : est ? <>
          <div className="od-row" style={{ "--od-gap": "var(--s-4)", alignItems: "baseline", padding: "var(--s-4) 0" } as React.CSSProperties}>
            <b className="level-band" style={{ fontSize: "var(--fs-34)", color: "var(--green-dark)" }}>
              {est.low === est.high ? est.band : `${est.low}–${est.high}`}
            </b>
            {est.trend && <span className="small muted">{t(`progress.levelTrend.${est.trend}`)}</span>}
            <span className="od-fill" />
            <span className="small muted">{t(`progress.levelConfidence.${est.confidence}`)}</span>
          </div>
          {suggestion && !dismissed && <div className="od-row" style={{ "--od-gap": "var(--s-3)", alignItems: "center" } as React.CSSProperties}>
            <span className="small od-fill">
              {t(suggestion.direction === "up" ? "progress.levelUp" : "progress.levelDown", { band: est!.band, target: suggestion.target })}
            </span>
            <button className="small link-btn" onClick={dismiss}>{t("progress.levelDismiss")}</button>
          </div>}
        </> : <p className="muted small" style={{ margin: 0 }}>{t("progress.levelNeedMore", { n: CEFR_MIN_TURNS })}</p>}
    </figure>
  );
}

export function ProgressCharts({ xpDays, wordDays, accuracy, speech, scores = [], level, lang, profileId, enrollmentId }:
  { xpDays: Record<string, number>; wordDays: Record<string, number>; accuracy: Stats["accuracy"]; speech: Record<string, number>;
    scores?: ScoredTurn[]; level?: Cefr; lang?: string; profileId: number; enrollmentId?: number }) {
  const { t } = useTranslation();
  const end = today();
  const xpRange = lastDays(end, 14), wordRange = lastDays(end, 30);
  const xp = xpRange.map((d) => xpDays[d] ?? 0);
  const words = runningTotal(wordDays, wordRange);
  const added = words[words.length - 1] - (words[0] - (wordDays[wordRange[0]] ?? 0));
  const weeks = lastWeeks(end, 8), wpm = weeks.map((w) => speech[w] ?? 0), spoken = wpm.filter(Boolean);
  return (
    <div className="od-grid profile-cards" style={{ "--od-cols": 2, "--od-gap": "var(--s-4)" } as React.CSSProperties}>
      <Chart title={t("progress.xpTitle")} summary={t("progress.xpSummary", { n: xp.reduce((a, b) => a + b, 0) })}
        days={xpRange} values={xp} kind="bar" color="var(--gold-dark)" unit="XP" />
      <Level rows={scores} level={level} lang={lang} profileId={profileId} enrollmentId={enrollmentId} />
      <Chart title={t("progress.wordsTitle")} summary={t("progress.wordsSummary", { n: words[words.length - 1], added })}
        days={wordRange} values={words} kind="line" color="var(--green)" unit={t("progress.words")} />
      <Accuracy acc={accuracy} />
      <Chart title={t("progress.speechTitle")}
        summary={spoken.length ? t("progress.speechSummary", { n: Math.round(spoken.reduce((a, b) => a + b, 0) / spoken.length) }) : t("progress.none")}
        days={weeks} values={wpm} kind="bar" color="var(--blue)" unit={t("progress.wpm")} />
    </div>
  );
}
