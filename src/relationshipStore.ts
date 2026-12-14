// Character relationship storage (#225) over any SqlDb: src/db.ts binds the app's database, the Node test binds sql.js.
// Split from src/db.ts for the same reason as src/turnScores.ts: the real SQL is exercised without the browser/Tauri
// module scope. XP is awarded per finished talk/call with a character; the level is always derived by src/relationship.ts.
import type { SqlDb } from "./migrate";
import { levelOf } from "./relationship.ts"; // .ts: node --test runs this file directly

export type CharacterRelationship = {
  profile_id: number; character_id: string; xp: number; seen: number; updated_at: string;
};
/** What one award changed, enough for the level-up toast; `leveledUp` is true only in the award that crossed a threshold. */
export type AwardedXp = { xp: number; level: number; leveledUp: boolean };

const REL_COLS = "profile_id, character_id, xp, seen, updated_at";

export async function relationshipFor(d: SqlDb, profileId: number, characterId: string) {
  const [r] = await d.select<CharacterRelationship>(
    `SELECT ${REL_COLS} FROM character_relationship WHERE profile_id = $1 AND character_id = $2`, [profileId, characterId]);
  return r ?? null;
}

export async function listRelationships(d: SqlDb, profileId: number) {
  return d.select<CharacterRelationship>(`SELECT ${REL_COLS} FROM character_relationship WHERE profile_id = $1 ORDER BY character_id`, [profileId]);
}

/** Adds `xp` for the character; callers award only a finished talk/call. Null when there is nothing to award. */
export async function addCharacterXp(d: SqlDb, profileId: number, characterId: string, xp: number): Promise<AwardedXp | null> {
  if (!Number.isFinite(xp) || xp <= 0) return null;
  const before = await relationshipFor(d, profileId, characterId);
  await d.execute(
    `INSERT INTO character_relationship(profile_id, character_id, xp) VALUES ($1, $2, $3)
     ON CONFLICT(profile_id, character_id) DO UPDATE SET xp = xp + $3, updated_at = CURRENT_TIMESTAMP`,
    [profileId, characterId, xp]);
  const after = await relationshipFor(d, profileId, characterId);
  if (!after) return null;
  const level = levelOf(after.xp);
  return { xp: after.xp, level, leveledUp: level > levelOf(before?.xp ?? 0) };
}

/** Advances the seen cursor to at least `seen` (never backwards) after the learner has been shown that many moments. */
export async function markMomentsSeen(d: SqlDb, profileId: number, characterId: string, seen: number) {
  if (!Number.isFinite(seen) || seen <= 0) return;
  await d.execute(
    "UPDATE character_relationship SET seen = MAX(seen, $3), updated_at = CURRENT_TIMESTAMP WHERE profile_id = $1 AND character_id = $2",
    [profileId, characterId, seen]);
}
