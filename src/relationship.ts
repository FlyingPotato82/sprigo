// Character relationship (#225): the XP earned with one character and the level it buys. Pure, so the storage in
// src/db.ts (character_relationship, migration v15) and the UI share the same math. Character XP is the session XP
// earned in a finished chat/call with that character; it is independent of the enrollment's XP and uses its own levels.
// Tested by src/relationship.test.ts.

/** Total XP for the first level; each next level costs this much more than the one before. */
export const LEVEL_XP_BASE = 50;
export const LEVEL_XP_STEP = 25;

/** A story moment the character may share once the relationship reaches `level`; the cue is English prompt text. */
export type StoryMoment = { level: number; text: string };

/** Total XP needed to be at `level`; level 0 is a character the learner has not practised with. */
export function xpForLevel(level: number): number {
  if (level <= 0) return 0;
  return level * LEVEL_XP_BASE + (LEVEL_XP_STEP * level * (level - 1)) / 2;
}

/** The level an XP total has reached: the highest level whose threshold it meets. */
export function levelOf(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 0;
  let level = 0;
  while (xpForLevel(level + 1) <= xp) level++;
  return level;
}

/** XP still needed to reach the next level from `xp` at `level`. */
export function xpToNext(level: number, xp: number): number {
  return Math.max(0, xpForLevel(level + 1) - xp);
}

/** The moments a level has unlocked, lowest level first. A character with no `story` unlocks nothing. */
export function unlockedMoments(level: number, story: readonly StoryMoment[] = []): StoryMoment[] {
  return story.filter((m) => m.level <= level).sort((a, b) => a.level - b.level);
}

/** The next moment to show, or null: `seen` counts the moments already shown, in unlock order. */
export function nextMoment(level: number, seen: number, story: readonly StoryMoment[] = []): StoryMoment | null {
  return unlockedMoments(level, story)[Math.max(0, seen)] ?? null;
}
