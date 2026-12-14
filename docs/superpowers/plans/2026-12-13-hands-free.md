# Hands-free continuous conversation plan (#32, milestone v1.19)

Goal: a mode on the live tutor call where the learner never touches the screen — the call keeps going turn after
turn on voice activity detection alone, with voice commands for "repeat", "slower", "what does X mean" and "stop",
a spoken summary of corrections at the end, and a 10-minute no-touch session from start to finish.

Flow per PR: `feat/<name>` from `feature/v1.19` → PR into `feature/v1.19` with `Refs #32` (last PR `Closes #32`).
Every PR: `pnpm test`, `pnpm build` (tsc), `pnpm test:e2e` when UI changes; locale key parity everywhere
(`src/locales.test.ts`).

## What already requires no touch (build on it, don't rebuild)
- The call auto-opens the mic when speech is on: `TutorCall.tsx:406-412` (`sttReady().then(ok => ok && s.speakOn ?
  micStart(false))`), then `fire({ kind: "start" })` greets the learner.
- VAD cuts each utterance and transcribes it, feeding `input("user_said", …)` (`src/stt.ts:233-252`,
  `TutorCall.tsx:336`), and barge-in already stops the tutor when the learner speaks over them (`TutorCall.tsx:339`).
- Silence nudges and check-ins already auto-advance a stalled call (`src/tutor.ts:109-113`, `TutorCall.tsx:128-136`).
- The `end` action already stops on "goodbye" (`TutorCall.tsx:232` `if (r.action === "end") finish()`).

## Remaining touch points (what this plan removes)
- Ending: the learner must tap the phone button `end()` (`TutorCall.tsx:398`, `:506`) — hands-free must hear "stop"
  and end itself; a 10-minute timer is the fallback.
- Commands: "repeat", "slower", "what does X mean", "stop" have no path today — every utterance is treated as a
  `user_said` conversation turn.
- The end summary is on screen only (`result.fixes`, `TutorCall.tsx:442-445`) — hands-free must also speak it.

## Decisions (agreed)
- Hands-free is a **mode on the live tutor call** (not the chat, not drills). A "Hands-free" toggle on the call bar;
  when on, it hides the controls the mode doesn't need and arms auto-end. Off = today exactly.
- Commands are recognized **locally** by a small pure matcher over the transcript — no model call and no extra
  latency to decide *what* the learner asked (the model is still used to *answer* "what does X mean"). Deterministic,
  testable, and it never mistakes a conversation word for a command (phrases are context-independent).
- "repeat" and "slower" are handled locally (re-speak the last tutor line, at `SPEED.slow` for "slower");
  "what does X mean" becomes a new tutor event so the model explains; "stop"/"end" calls `finish()`.
- End-of-session corrections summary is one extra `generatePlain`-style call at `finish()` turning `c.fixes` into a
  short spoken recap; it fails soft to the existing on-screen list.

## Steps
- [x] 1. Command matcher + tutor events/actions — `feat/hf-commands`
- [x] 2. Command handlers (repeat/slower/define/stop) in the call + hands-free mode toggle — `feat/hf-call`
- [x] 3. 10-minute auto-end + spoken corrections summary at finish — `feat/hf-summary` (Closes #32)
  - Command phrases stay in `DEFAULT_PHRASES` (en + tr, owner decision); no `handsFree.commands.*` locale block until
    another language's phrases are translated, so the block would only duplicate English text. The hint lists the
    phrases the matcher knows.

## 1. Command matcher + events — `feat/hf-commands`
`src/tutor.ts`
- Extend `TutorEvent` (`:10-23`) with `{ kind: "repeat" }`, `{ kind: "slower" }`, `{ kind: "what_means"; word: string }`,
  and `{ kind: "voice_stop" }`. Add matching `describeEvent` lines (`:76-93`): repeat → "The learner asked you to
  repeat what you just said (the app already replayed it; just acknowledge briefly if you like)."; slower →
  similar; `what_means` → `The learner asked what "<word>" means. Explain it simply in the target language, with a
  short ${native} translation, as a tutor would.`; `voice_stop` → "The learner said they want to stop; say a warm
  goodbye and use action end." Keep `describeEvent` pure.
- New `src/handsfree.ts` (pure): `commandOf(text: string, phrases: CommandPhrases): Command | null`, where
  `Command = { kind: "repeat" | "slower" | "stop" | "what_means"; word?: string }`. `CommandPhrases` carries the
  matched phrases (native + target) loaded from locales; normalize case/diacritics before matching. `what_means`
  extracts the word after the phrase (`/what (does|is|means?) ?(.+)? (mean)\b/i` on the normalized text, word capped
  at ~40 chars); empty word → `null` (the tutor naturally asks "which word?"). Unknown → `null` (a normal turn).
- `src/handsfree.test.ts`: each command word and a near-miss ("stop it", "what does libro mean") with `|`- and
  diacritic variants; a normal sentence ("I would like a coffee") is `null`; stop may not fire mid-sentence.

## 2. Handlers + mode toggle — `feat/hf-call`
`src/TutorCall.tsx`
- In `input` (`:261-273`): before `fire({ kind, text })`, run `commandOf` on the trimmed text when `c.handsfree` is
  on. On `repeat` → re-`voice(lastTutorText)`; `slower` → re-`voice(lastTutorText, undefined, SPEED.slow)` (the
  `speak` signature already takes `speed` — `src/tts.ts:360`; `SPEED.slow` at `:62`); `stop` → `finish()`; `what_means`
  → `fire({ kind: "what_means", word })`. Do not `push` a learner turn for any command (they're meta, not speech).
- Keep `lastTutor` text handy: the call already keeps `spoken`/`lastTutor` (`:424-425`), but it derives from `msgs` with
  `via === "voice"`, which excludes streamed captions before `push` — store `c.lastSay` on each `voice()` call instead
  (a ref field in `Call`, `:35-46`), so repeat/slower always has the last spoken line.
- Add `const [handsfree, setHandsfree] = useState(false)`; a call-bar toggle (`:498-508`) `aria-pressed` like the
  captions button (`:501`); when on, hide the `drawer`/`captions`/`practice`/mic/hold buttons that require touch and
  show only the end (or nothing) plus a hint line. Locale key `tutor.handsfree`.
- `c.handsfree` ref mirrors the state (like `c.pr` at `:100`) so the async `input` path reads it without a stale
  closure; when it turns on, `armSilence()` immediately so a quiet start nudges.

## 3. Auto-end + spoken summary — `feat/hf-summary` (Closes #32)
`src/TutorCall.tsx`
- A `HANDS_FREE_MS = 10 * 60_000` ref timer armed when hands-free turns on; on expiry `finish()`. (The `finish()` →
  `r.action === "end"` path already exists; the timer is the no-touch guarantee.)
- `finish()` (`:384-397`): when hands-free and `c.fixes.length`, before `setResult`, issue one short recap call —
  `generatePlain` or a tiny `z.object({ summary: z.string() })` `generate` with `c.fixes` — and `voice(summary)` it;
  on failure, fall back to the existing `call-fixes` list unimpeded. Keep it non-blocking for the result screen
  (show the result, speak the summary). Reuse `c.fixes` contents, which are already bounded (`correction` is
  `NOTES_MAX`-adjacent, trimmed at `TutorCall.tsx:215`).
- e2e (`e2e/handsfree.spec.ts`): toggle hands-free (no toast/error), assert the touch-dependent buttons hide;
  (smoke) the grammar test can't drive real speech, so the 10-min auto-end and spoken summary are covered by unit
  tests on `commandOf`/`finish` path plus a manual device check noted in the PR; the e2e asserts the mode UI only.
- Locale keys `tutor.handsfree`, `tutor.handsfreeHint`, `tutor.handsfreeSummary*`, and the command phrases under a
  new `handsFree.commands.*` block (native + target language dirs) in every `src/locales/*.json`; parity test passes.
- `docs/FEATURES.md` + `docs/DECISIONS.md` entry; close #32.

## Acceptance
- `pnpm test`: `commandOf` maps each command and rejects lookalikes; repeat/slower don't create a learner turn;
  `describeEvent` for the new events is deterministic; `finish`'s summary call fails soft.
- A 10-minute session runs start to end without a touch: `stt` stays open, `fire({kind:"start"})` greets, silence
  nudges keep it moving, "stop" (`voice_stop`) or the timer ends it, and the corrections are spoken.
- Commands do not fire on normal speech; "what does X mean" explains X in context.
- Touching the screen is still fully available (toggle off = today).
- `pnpm build`, `pnpm test:e2e`, `cargo test` (src-tauri) pass.

## Open questions (with recommended defaults)
- **Command vocabulary & languages** — default a fixed English + the course's two bundled test locales (en/tr) in
  `handsfree.ts`, with the rest driven by a `handsFree.commands.*` locale block (English text copied where untranslated
  so parity passes). Ship en/tr first; add languages as translations arrive.
- **"What does X mean" fallback** — default: empty word after the phrase → treat as `null` (the tutor asks "which
  word?" via its own judgment) rather than inventing a dictionary; no bundled dictionary is added (no new dep).
- **Auto-end exactly at 10 min, or grace?** — default end at 10 min (meets "10-minute session"); the learner can stop
  early with "stop". A "keep going" prompt could be a later refinement.
- **Spoken summary language** — default the native language (`profile.native_lang`), matching `correction` notes
  (`src/tutor.ts:67`); target-language recap is a stretch goal.

## Risks / notes
- Voice commands are inherently fragile with ASR; the matcher is phrase-scoped and case/diacritic-insensitive, and a
  failed command is just a normal turn — no wrong behavior. The tutor's own `describeEvent` gives a second, model-side
  safety net for the command events.
- "repeat"/"slower" replay the *last spoken line*; if the learner cut it off (`c.cut`), replay the line, not the tail.
  Use `c.lastSay` (a ref kept on every `voice()`), not the filtered `lastTutor`, to avoid missing streamed sentences.
- The 10-minute timer and spoken summary are desktop/Tauri-call-only; the phone companion call already flows through
  `TutorCall` and inherits them (mic/STT are the desktop's), so no separate work.
- A summary call adds one model call at the end; it is gated to hands-free mode and fails soft — no latency in the
  interactive loop.

## Owner decisions (2026-12-13)
- Voice commands: en + tr seeded; other languages added as translated.
- Auto-end at 10 minutes ("stop" can end earlier); spoken summary in the native language.
- Other open questions: take the recommended defaults.
