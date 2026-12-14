// Character relationship math (#225): level thresholds and story-moment unlocks, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVEL_XP_BASE, LEVEL_XP_STEP, MAX_LEVEL, levelOf, nextMoment, unlockedMoments, xpForLevel, xpToNext, type StoryMoment } from "./relationship.ts";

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

test("levelOf stays exact at every threshold and caps at MAX_LEVEL", () => {
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const at = xpForLevel(level);
    assert.equal(levelOf(at), level, `threshold ${level}`);
    assert.equal(levelOf(at - 1), level - 1, `just under ${level}`);
  }
  assert.equal(levelOf(xpForLevel(MAX_LEVEL) + 1), MAX_LEVEL);
  assert.equal(MAX_LEVEL, 100);
});

test("levelOf returns fast for extreme input: NaN, Infinity, 9.22e18 and 1e300", () => {
  assert.equal(levelOf(Number.NaN), 0);
  assert.equal(levelOf(Number.POSITIVE_INFINITY), MAX_LEVEL);
  assert.equal(levelOf(9.22e18), MAX_LEVEL);
  assert.equal(levelOf(1e300), MAX_LEVEL);
});

test("xpToNext is the XP still needed for the next level, derived from the XP", () => {
  assert.equal(xpToNext(0), 50);
  assert.equal(xpToNext(30), 20);
  assert.equal(xpToNext(50), 75);
  assert.equal(xpToNext(100), 25);
  assert.equal(xpToNext(125), 100, "level 2 to level 3");
  assert.equal(xpToNext(500), 175);
  assert.equal(xpToNext(Number.POSITIVE_INFINITY), 0, "maxed out");
  assert.equal(xpToNext(xpForLevel(MAX_LEVEL)), 0, "MAX_LEVEL has no next");
  assert.equal(xpToNext(1e300), 0);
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
