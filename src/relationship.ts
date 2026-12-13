// Character relationship (#225): the XP earned with one character and the level it buys. Pure, so the storage in
// src/db.ts (character_relationship, migration v15) and the UI share the same math. Character XP is the session XP
// earned in a finished chat/call with that character; it is independent of the enrollment's XP and uses its own levels.
// Tested by src/relationship.test.ts.

/** Total XP for the first level; each next level costs this much more than the one before. */
export const LEVEL_XP_BASE = 50;
export const LEVEL_XP_STEP = 25;
/** Highest level a relationship can reach; XP past it still counts but buys no further level. */
export const MAX_LEVEL = 100;

const LEVEL_XP_LINEAR = LEVEL_XP_BASE - LEVEL_XP_STEP / 2;

/** A story moment the character may share once the relationship reaches `level`; the cue is English prompt text. */
export type StoryMoment = { level: number; text: string };

/** Total XP needed to be at `level`; level 0 is a character the learner has not practised with. */
export function xpForLevel(level: number): number {
  if (level <= 0) return 0;
  return level * LEVEL_XP_BASE + (LEVEL_XP_STEP * level * (level - 1)) / 2;
}

/** The level an XP total has reached: the highest level whose threshold it meets, capped at MAX_LEVEL. */
export function levelOf(xp: number): number {
  if (!(xp > 0)) return 0; // zero, negative and NaN
  if (xp === Number.POSITIVE_INFINITY) return MAX_LEVEL;
  // The closed form of xpForLevel's inverse (n²·STEP/2 + n·LINEAR = xp): float rounding can land on either side of a
  // threshold, so the walk below corrects it by at most one step.
  let level = Math.floor((Math.sqrt(LEVEL_XP_LINEAR ** 2 + 2 * LEVEL_XP_STEP * xp) - LEVEL_XP_LINEAR) / LEVEL_XP_STEP);
  level = Math.min(Math.max(level, 0), MAX_LEVEL);
  while (level > 0 && xpForLevel(level) > xp) level--;
  while (level < MAX_LEVEL && xpForLevel(level + 1) <= xp) level++;
  return level;
}

/** XP still needed for the next level; 0 at MAX_LEVEL. The level is derived from the XP. */
export function xpToNext(xp: number): number {
  const level = levelOf(xp);
  return level >= MAX_LEVEL ? 0 : Math.max(0, xpForLevel(level + 1) - xp);
}

/** Every moment the level has unlocked, lowest level first; a character with no `story` unlocks nothing.
 *  This is the full list: `seen` is a positional cursor over it, applied only by `nextMoment`. */
export function unlockedMoments(level: number, story: readonly StoryMoment[] = []): StoryMoment[] {
  return story.filter((m) => m.level <= level).sort((a, b) => a.level - b.level);
}

/** The next moment to show, or null: `seen` counts the moments already shown, in unlockedMoments order. */
export function nextMoment(level: number, seen: number, story: readonly StoryMoment[] = []): StoryMoment | null {
  return unlockedMoments(level, story)[Math.max(0, seen)] ?? null;
}
