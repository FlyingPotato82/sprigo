# Character relationship plan (#225, milestone v1.19)

Goal: give each character a relationship that grows as the learner practises with them — per-character XP and
levels (built-in and custom tutors), story moments unlocked at levels, memories tagged with the character they came
from (while keeping the shared profile memory), and UI: a level ring on the character card, an unlock toast, and a
"your story with X" list.

Flow per PR: `feat/<name>` from `feature/v1.19` → PR into `feature/v1.19` with `Refs #225` (last PR `Closes #225`).
Every PR: `pnpm test`, `pnpm build` (tsc), `pnpm test:e2e` when UI changes; locale key parity everywhere
(`src/locales.test.ts`). There is no "talks" table today — scores live in `turn_scores` (migration v14), sessions in
`speech_sessions` (v13 `who`), and there is no persistent record of a finished talk — so this adds one.

## Decisions (agreed)
- Relationship is keyed by **character id**, not name: built-in `BuiltinId` or `custom:<uuid>` (`src/characters.ts:89`).
  `speech_sessions.who` already stores the id (`src/db.ts:469-475`), whereas `turn_scores.character` stores the name
  (`src/TutorCall.tsx:115`, `src/Talk.tsx:404`) — names can be edited on custom tutors, so the id is the stable key.
- New table `character_relationship(profile_id, character_id, xp, seen, updated_at)` (migration v15), plus
  `ALTER TABLE memories ADD COLUMN character_id` (nullable). `character_id` stores the id (`mia`, `custom:<uuid>`),
  never the display name. The level is never stored: it is always `levelOf(xp)`. Both additive — no `PRAGMA foreign_keys` rebuild needed.
- XP/level math and unlock rules are a pure module (`src/relationship.ts`), tested with `node --test`, like
  `memory.ts` / `turnScore.ts`. Level is derived from XP by thresholds (no stored level changes).
- Character XP is awarded at talk/call finish, independently of enrollment XP (which stays untouched): the same
  `xp` the session already computes is also added to the character, but only when a talk actually finishes.
- Story moments are optional `story?` data on built-in `Character` and on the `tutorPackage` schema (backward
  compatible). Moments are short *English cue lines* the persona prompt may share (the model renders them in the
  target language), keeping characters language-agnostic — see Open questions.
- Imported tutors still never write memory (`remembersLearner`, `src/tutors.ts:223`); memory tagging applies only to
  built-ins and local tutors.
- `seen` counts moments **shared in a talk**, not moments unlocked or listed: `storyCue` advances the cursor
  (forward-only) when it puts a moment into that talk's prompt, once per talk. The story list only displays.

## Steps
- [x] 1. Migration v15 + DB accessors + `src/relationship.ts` (XP/level/unlock math) — `feat/rel-core`
- [x] 2. Award character XP at finish in `Talk.tsx` and `TutorCall.tsx`; tag memory by character — `feat/rel-award`
- [x] 3. Story moments data (`characters.ts` + `tutorPackage` schema) and persona-prompt feed — `feat/rel-story`
- [x] 4. UI: level ring, unlock toast, "your story with X" list — `feat/rel-ui` (Closes #225)

## 1. Core: migration, accessors, relationship math — `feat/rel-core`
`src/migrations.ts` (append after v14, `:176-196`)
- v15: `CREATE TABLE character_relationship(profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
  DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(profile_id, character_id));` plus
  `ALTER TABLE memories ADD COLUMN character_id TEXT;` (keep `memories.character_id` nullable so shared profile memory
  stays shared when empty; it stores the character id, never the name).
- `src/memory.ts`: add `character_id: string | null` to `Memory` (`:8`); `cleanOps` unchanged (tags are per-session).
- `src/db.ts`: `listMemories` (`:398-400`) selects the new `character_id` column; `applyMemoryOps` (`:418-424`) takes an
  optional `characterId?` and writes it on `INSERT` (`:422`).
- New `src/relationship.ts` (pure): `LEVEL_XP_BASE`/threshold table with a `MAX_LEVEL` cap, `levelOf(xp): number` (closed
  form plus a float correction step: extreme input like `Infinity` or `1e300` returns at once), `xpToNext(xp)` (derives
  the level itself), `unlockedMoments(level, story?)` returning *every* moment whose `level <= level`, and
  `nextMoment(level, seen, story?)` applying the positional `seen` cursor. `StoryMoment` is defined here so steps 3–4
  share one type. Imported/local tutors use the same thresholds.
- New `src/relationship.test.ts`: level boundaries, extreme input, `xpToNext`, unlock rules, and that a character with
  no `story` array unlocks nothing.

## 2. Award + memory tag — `feat/rel-award`
`src/db.ts` (next to `addXp` `:179-181` and the turn-score bindings `:507-513`)
- `addCharacterXp(profileId, characterId, xp)`: `INSERT ... ON CONFLICT DO UPDATE SET xp = xp + $3, updated_at =
  CURRENT_TIMESTAMP`, returning the new `{ xp, level: levelOf(xp), leveledUp: boolean }` (the level is derived, never
  stored) so the caller can toast. `listRelationships(profileId)`, `relationshipFor(profileId, characterId)` for the UI.
- `src/Talk.tsx` `finish` (`:491-503`) and `stepOut` (`:473-490`): after `gainXp(xp)` (and only when `xp > 0` and
  `profile` present), `void db.addCharacterXp(profile.id, talk.who, xp).then(rel => rel.leveledUp && toastOf(...))`.
  Skip drills (`finish` can be a drill end with the same `talk.who`; a drill is practice, not a relationship — gate
  on `!drill` like `remember` does at `:466-471`).
- `src/TutorCall.tsx` `finish` (`:384-397`): same `addCharacterXp(profile.id, who, xp)` after `gainXp(xp)`.
- Memory tagging: `src/lessons.ts` `rememberSession` (`:415-424`) gains a `characterId: string | null` param, passed to
  `applyMemoryOps`; `Talk.tsx:469` passes `rehearse ? null : who`… but a rehearsal is a scene where the learner
  plays a role, so tag only real chats/calls. `TutorCall.tsx:395` passes `who`. Keep the `remembersLearner(ch)`
  guard in place (imported tutors pass `undefined`). `learnerFacts` (`:404-411`) still reads the shared pool
  (`pickMemories` unchanged).
- Add a node test in `src/turnScores.test.ts`-style for `addCharacterXp` upsert/level-up (sql.js binding, like
  `turnScores.test.ts` does with a raw `SqlDb`).

## 3. Story moments — `feat/rel-story`
`src/characters.ts`
- Reuse `StoryMoment` from `src/relationship.ts` (one type for data, math and UI). Add `story?: StoryMoment[]`
  to `Character` (`:15`) and seed a few characters with 2-3 cues (`mia`, `kai`, `emma`, `leo`) so the UI and unlock
  toast have real data; leave the rest undefined to prove backward compatibility.
- `src/tutors.ts`: add an optional `story` array to `fields` (`:80-88`) with `level: z.int().min(1)` +
  `text: z.string().trim().min(1).max(...)` capped and unique levels (a `superRefine` or reuse `checks` `:91-101`);
  `tutorPackage` picks it up automatically, and old packages without `story` still parse (this is the backward-compat
  acceptance). `toCharacter` (`:155-163`) forwards `story`. `TUTOR_JSON_SCHEMA` (`:124`) regenerates.
- `src/tutors.test.ts` (or `characters.test.ts`): a package with `story` parses; one without still parses; a bad
  `story` (negative/duplicate level, empty text) is rejected with a readable error.
- Prompt feed: `src/lessons.ts` `chatTurn` (`:275-309`) and `tutorTurn` (`:391-399`) / `src/tutor.ts` `tutorSystem`
  (`:48-74`): pass the unlocked moment cues as extra persona lines ("The learner has earned these new things you may
  share when it fits: <cue>…"), reading the relationship row at call/talk start (not per turn). Keep it one
  `addCharacterXp`-adjacent read; a missing row means no cue lines.

## 4. UI — `feat/rel-ui` (Closes #225)
`src/screens/Screens.tsx` `Roleplay` (`:753-785`) and `castOf` (`:43-46`)
- Load relationships once per profile (like `store.tsx` `tutors` at `:98`, `:144`): a `relationships` map on the app
  context or a local `useEffect` in `Roleplay` reading `db.listRelationships(profile.id)`, reloaded after a talk.
- Level ring: wrap `Face` in `rp-face` (`:769`) with a small SVG ring showing `xpToNext` progress, colored by the
  character's `color`; hidden for a character with no XP yet.
- Unlock toast: when `addCharacterXp` reports `leveledUp`, `toast(t("roleplay.levelUp", { name, level }))`
  (`store.tsx` `toast` `:73`); the Talk/Call finish hook does this (step 2 already returns `leveledUp`).
- "your story with X" list: a new `StoryList` sheet opened from a small button/link on the card, listing unlocked
  moments; fed from `relationship.seen` + `story`. It only displays: a moment is `seen` once a talk shares it, and
  `storyCue` advances the cursor (`markMomentsSeen`, forward-only) as it injects the cue, once per talk. The "New"
  mark on the card and in the list is a moment whose index in `unlockedMoments` is ≥ `seen`.
- Locale keys `roleplay.levelRing*`, `roleplay.levelUp`, `roleplay.storyTitle`, `roleplay.storyEmpty`,
  `roleplay.storyNew` in every locale file; parity test passes.
- e2e (`e2e/relationship.spec.ts`): finishing a chat raises the character's XP (ring `aria`/width changes), and a
  short chat that lands a level shows the unlock toast. (Level thresholds in step 1 are low enough to hit in one
  test talk.) Opening the story list leaves "New" in place; a later talk that starts at that level shares the moment,
  and finishing it clears the mark.

## Acceptance
- `pnpm test`: XP/level math and unlock rules; `addCharacterXp` upsert/level-up; package with/without `story` parses;
  bad `story` rejected.
- Tutor package schema is backward compatible: an existing `sprigo-tutor.json` without `story` imports unchanged.
- e2e: finishing a talk raises character XP; reaching a level shows the moment/toast; the story list lists them.
- Imported tutors never write memory and never tag it (guard unchanged); memory with no character stays shared.
- `pnpm build`, `pnpm test:e2e`, `cargo test` (src-tauri) pass.

## Open questions (with recommended defaults)
- **Does character XP equal session XP?** — default yes (same `xp` the session already computes); it is simple, and
  level thresholds in `relationship.ts` are separate from enrollment, so no balance coupling.
- **Story-moment language** — default English cues (characters are language-agnostic today). Alternatives: per-language
  `story` text (heavier data, more locale work) or storing target-language lines per course. Defer until a learner asks.
- **Drills count toward the relationship?** — default no (drills are fluency practice and can end with 0 XP/time-out;
  treat like `remember` does).
- **`seen` mechanics** — agreed: a `seen` counter on the row, counting moments shared in a talk (the cue entered that
  talk's prompt), not moments unlocked or listed. A JSON array of level-ids can replace it later if per-moment state
  is ever needed.

## Risks / notes
- The `memories.character_id` column is nullable; existing rows keep `NULL` and stay shared. `listMemories` and the
  memory prompt do not change behavior for them.
- Character XP is independent of `enrollments.xp`; deleting a profile removes the relationship rows explicitly in
  `src/profileDelete.ts` (and would cascade via REFERENCES profiles), and deleting a custom tutor leaves the
  relationship row orphaned (harmless; `characterOf` just won't resolve it) — acceptable for v1, note it in DECISIONS.
- Awarding on `finish` only (not per turn) means an abandoned call gains nothing; matches XP behavior today.

## Owner decisions (2026-12-13)
- Character XP = the session XP earned with that character, with its own level thresholds. Drills do not count.
- Other open questions: take the recommended defaults.
