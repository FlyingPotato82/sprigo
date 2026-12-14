// The UI side of per-sentence scores (#223): a compact label under a learner line, its detail on tap, and the
// end-of-talk summary. Numbers stay in the database; only labels and corrections reach the screen.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./icons";
import { goodShare, scoreVerdict, topCorrections, type ScoreItem } from "./scoreSummary";
import { scoreLabel, type TurnScore } from "./turnScore";
import { useApp } from "./store";
import { nativeDir } from "./textDir";

const AXES = ["grammar", "vocab", "fluency"] as const;

/** Under one learner bubble: a check or a spark, tap for the correction, the note and per-axis labels. */
export function ScoreBadge({ score, corrected }: { score: TurnScore; corrected?: boolean }) {
  const { t } = useTranslation();
  const { profile } = useApp();
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const verdict = scoreVerdict(score, corrected);
  const label = (v: boolean) => t(v ? "score.good" : "score.needsWork");
  const verdictLabel = label(verdict === "good");
  return (
    <div className="score-badge" aria-live="polite">
      <button type="button" className={`score-pill ${verdict}`} aria-expanded={open} aria-controls={detailId}
        aria-label={`${t("score.details")}: ${verdictLabel}`} onClick={() => setOpen((v) => !v)}>
        <Icon name={verdict === "good" ? "check" : "spark"} />
        <span>{verdictLabel}</span>
      </button>
      <div className="score-detail" id={detailId} hidden={!open}>
        {/* The tutor's inline correction already shows the fix; do not print the same sentence twice. */}
        {score.corrected && !corrected && <p className="score-corrected"><b>{t("score.corrected")}</b> {score.corrected}</p>}
        {score.note && <p className="muted small" dir={nativeDir(profile?.native_lang)}>{score.note}</p>}
        <div className="score-axes">
          {AXES.map((a) => {
            const good = scoreLabel(score[a]) === "good";
            return (
              <span key={a} className={`score-axis ${good ? "good" : "needs-work"}`}>
                <Icon name={good ? "check" : "spark"} />{t(`score.${a}`)}: {label(good)}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** End of a chat, rehearsal or call: how many sentences were good and the corrections worth remembering. */
export function ScoreSummary({ items }: { items: ScoreItem[] }) {
  const { t } = useTranslation();
  if (!items.length) return null;
  const share = goodShare(items), top = topCorrections(items);
  return (
    <div className="score-summary card">
      <b>{t("score.summary", { good: share.good, total: share.total })}</b>
      {top.length > 0 && (
        <>
          <h3>{t("score.corrections")}</h3>
          {top.map((x) => (
            <p key={x.turn} className="fix score-fix">
              <Icon name="spark" />
              <span>{x.text && <del>{x.text}</del>}{x.text && " "}<ins>{x.score.corrected}</ins></span>
            </p>
          ))}
        </>
      )}
    </div>
  );
}
