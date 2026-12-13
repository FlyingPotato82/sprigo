// In-app feedback and surveys (#233): the sheet behind Settings → Send feedback, and the one survey card the Learn
// screen may show. Every network call and the wire format live in src/feedback.ts; this file is the UI.
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "./store";
import { getSetting } from "./db";
import { openLink } from "./Help";
import {
  BODY_MAX, COMMENT_MAX, KINDS, SURVEYS_CHECK, SURVEYS_DONE, doneIds, fetchActiveSurvey, feedbackProblem, refused,
  sendFeedback, sendSurveyResponse, surveyCheckOn, withDone, type FeedbackKind, type Survey,
} from "./feedback";

const gap = (g: string) => ({ "--od-gap": g }) as React.CSSProperties;
/** For learners who would rather write where the code is. */
export const GITHUB_ISSUES = "https://github.com/ozerozdas/sprigo/issues/new/choose";

/** Settings → Send feedback: kind, text with its counter, the anonymity line, and a GitHub way out. */
export function FeedbackSheet() {
  const { t } = useTranslation();
  const { closeSheet } = useApp();
  const [kind, setKind] = useState<FeedbackKind>("feature");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  const send = async () => {
    const problem = feedbackProblem(body);
    if (problem) { setErr(t(`feedback.${problem}`, { max: BODY_MAX })); return; }
    setBusy(true); setErr("");
    // A failed send keeps the text and the sheet: nothing was delivered, so the learner can try again.
    try { await sendFeedback({ kind, body }); setSent(true); }
    catch (e) { setErr(t(refused(e) ? "feedback.rejected" : "feedback.error")); }
    finally { setBusy(false); }
  };

  if (sent) return (
    <div className="od-stack" style={gap("var(--s-4)")}>
      <h3>{t("feedback.sent")}</h3>
      <p className="muted">{t("feedback.sentDesc")}</p>
      <button className="btn btn-primary btn-block" onClick={closeSheet}>{t("feedback.close")}</button>
    </div>
  );
  return (
    <div className="od-stack" style={gap("var(--s-4)")}>
      <h3>{t("feedback.title")}</h3>
      <div className="seg" role="radiogroup" aria-label={t("feedback.kind")}>
        {KINDS.map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} className={`btn ${kind === k ? "btn-blue" : "btn-ghost"}`} onClick={() => setKind(k)}>
            {t(`feedback.${k}`)}
          </button>
        ))}
      </div>
      <label className="od-field" htmlFor="feedback-body">
        <span className="muted small">{t("feedback.placeholder")}</span>
        <textarea id="feedback-body" className="input" rows={6} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="od-row" style={gap("var(--s-3)")}>
        <span className="muted small od-fill">{t("feedback.anonymous")}</span>
        <span className="muted small" aria-live="off">{t("feedback.counter", { n: body.length, max: BODY_MAX })}</span>
      </div>
      {err && <p className="small" role="alert" style={{ color: "var(--red)" }}>{err}</p>}
      <div className="od-stack sheet-actions" style={gap("var(--s-3)")}>
        <button className="btn btn-primary btn-block" disabled={busy || !body.trim()} onClick={send}>
          {t(busy ? "feedback.sending" : "feedback.send")}
        </button>
        <button className="link-btn" style={{ alignSelf: "center" }} onClick={() => void openLink(GITHUB_ISSUES)}>
          {t("feedback.github")}
        </button>
      </div>
    </div>
  );
}

/** Answered and dismissed ids this device remembers; a storage failure only means the question comes back. */
const markDone = (id: string) => {
  try { localStorage.setItem(SURVEYS_DONE, withDone(localStorage.getItem(SURVEYS_DONE), id)); } catch { /* private mode */ }
};

/** The one survey this session asks about: the module keeps the answer, so StrictMode's second mount and a route
 *  change both reuse it instead of asking the server again. */
let asked: Promise<Survey | null> | null = null;
function surveyOnce(lang: string) {
  asked ??= (async () => {
    if (!surveyCheckOn(await getSetting(SURVEYS_CHECK).catch(() => null))) return null;
    let done: string[] = [];
    try { done = doneIds(localStorage.getItem(SURVEYS_DONE)); } catch { /* private mode */ }
    return fetchActiveSurvey(done, lang);
  })();
  return asked;
}

/** Turning the check off in Settings calls this, so a survey fetched earlier this session cannot show again. */
export function forgetSurvey() { asked = Promise.resolve(null); }

/** At most one survey on the Learn screen: answer it, or dismiss it for good. Silent unless there is one to show. */
export function SurveyCard() {
  const { t, i18n } = useTranslation();
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const commentId = useId();
  const lang = i18n.resolvedLanguage ?? i18n.language;

  useEffect(() => {
    let live = true;
    void surveyOnce(lang).then((s) => { if (live) setSurvey(s); });
    return () => { live = false; };
  }, [lang]);

  if (!survey) return null;
  const dismiss = () => { markDone(survey.id); setSurvey(null); };
  const answer = async () => {
    if (choice === null) return;
    setBusy(true); setErr("");
    // The server checks the `en` label at the chosen index; the learner saw the localized one.
    try { await sendSurveyResponse(survey.id, survey.optionKeys[choice] ?? survey.options[choice], comment); markDone(survey.id); setSurvey(null); }
    catch (e) { setErr(t(refused(e) ? "feedback.survey.rejected" : "feedback.error")); }
    finally { setBusy(false); }
  };

  return (
    <section className="card" aria-label={t("feedback.survey.title")} style={{ marginTop: "var(--s-6)", overflowWrap: "anywhere" }}>
      <div className="od-row" style={gap("var(--s-3)")}>
        <b className="od-fill">{t("feedback.survey.title")}</b>
        <button className="link-btn small" onClick={dismiss}>{t("feedback.survey.dismiss")}</button>
      </div>
      <p style={{ margin: "var(--s-3) 0" }}>{survey.question}</p>
      <div className="od-stack" style={gap("var(--s-3)")}>
        <div className="seg" role="radiogroup" aria-label={survey.question}>
          {survey.options.map((o, i) => (
            <button key={i} role="radio" aria-checked={choice === i} className={`btn ${choice === i ? "btn-blue" : "btn-ghost"}`} onClick={() => setChoice(i)}>
              {o}
            </button>
          ))}
        </div>
        {survey.allowComment && (
          <label className="od-field" htmlFor={commentId}>
            <span className="muted small">{t("feedback.survey.comment")}</span>
            <textarea id={commentId} className="input" rows={2} maxLength={COMMENT_MAX} value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
        )}
        {err && <p className="small" role="alert" style={{ color: "var(--red)" }}>{err}</p>}
        <button className="btn btn-primary" disabled={choice === null || busy} onClick={answer}>
          {t(busy ? "feedback.sending" : "feedback.survey.send")}
        </button>
      </div>
    </section>
  );
}
