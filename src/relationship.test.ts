// Character relationship math (#225): level thresholds and story-moment unlocks, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVEL_XP_BASE, LEVEL_XP_STEP, levelOf, nextMoment, unlockedMoments, xpForLevel, xpToNext, type StoryMoment } from "./relationship.ts";

test("xpForLevel grows by a fixed step per level", () => {
  assert.equal(LEVEL_XP_BASE, 50);
  assert.equal(LEVEL_XP_STEP, 25);
  assert.deepEqual([0, 1, 2, 3, 4].map(xpForLevel), [0, 50, 125, 225, 350]);
  assert.equal(xpForLevel(0), 0, "no relationship yet");
  assert.equal(xpForLevel(-2), 0);
});

test("levelOf takes the highest threshold the XP reaches", () => {
  assert.equal(levelOf(0), 0);
  assert.equal(levelOf(-30), 0);
  assert.equal(levelOf(Number.NaN), 0);
  assert.equal(levelOf(49), 0, "one XP short of level 1");
  assert.equal(levelOf(50), 1);
  assert.equal(levelOf(124), 1);
  assert.equal(levelOf(125), 2);
  assert.equal(levelOf(224), 2);
  assert.equal(levelOf(225), 3);
  assert.equal(levelOf(10_000), 26, "a talk a day for a year");
});

test("xpToNext is the XP still needed for the next level, never negative", () => {
  assert.equal(xpToNext(0, 0), 50);
  assert.equal(xpToNext(0, 30), 20);
  assert.equal(xpToNext(1, 50), 75);
  assert.equal(xpToNext(1, 100), 25);
  assert.equal(xpToNext(1, 125), 0, "already at level 2");
  assert.equal(xpToNext(1, 500), 0);
});

const story: StoryMoment[] = [
  { level: 4, text: "Mia mentions the hotel's rooftop." },
  { level: 1, text: "Mia remembers the learner's last stay." },
  { level: 2, text: "Mia recommends a place she loves." },
];

test("unlockedMoments keeps the earned ones, lowest level first", () => {
  assert.deepEqual(unlockedMoments(0, story), []);
  assert.deepEqual(unlockedMoments(1, story).map((m) => m.level), [1]);
  assert.deepEqual(unlockedMoments(2, story).map((m) => m.level), [1, 2]);
  assert.deepEqual(unlockedMoments(9, story).map((m) => m.level), [1, 2, 4]);
});

test("nextMoment walks the unlocked moments in order, then stops", () => {
  assert.equal(nextMoment(2, 0, story)?.level, 1);
  assert.equal(nextMoment(2, 1, story)?.level, 2);
  assert.equal(nextMoment(2, 2, story), null, "nothing new until level 4");
  assert.equal(nextMoment(2, -1, story)?.level, 1, "a bad count still shows the first");
  assert.equal(nextMoment(4, 2, story)?.level, 4);
  assert.equal(nextMoment(4, 3, story), null);
});

test("a character with no story unlocks nothing", () => {
  assert.deepEqual(unlockedMoments(10), []);
  assert.deepEqual(unlockedMoments(10, []), []);
  assert.equal(nextMoment(10, 0), null);
});
