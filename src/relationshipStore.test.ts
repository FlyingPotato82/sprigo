// Character relationship storage (#225): the real SQL from src/relationshipStore.ts against the sql.js test database.
import { test } from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js";
import { runMigrations } from "./migrate.ts";
import { MIGRATIONS } from "./migrations.ts";
import { wrapSqlJs } from "./sqljs.ts";
import { addCharacterXp, listRelationships, markMomentsSeen, relationshipFor } from "./relationshipStore.ts";
import { xpForLevel } from "./relationship.ts";

const SQL = await initSqlJs();

async function seeded() {
  const db = wrapSqlJs(new SQL.Database());
  await runMigrations(db, MIGRATIONS);
  await db.execute("INSERT INTO profiles(id, name, color, ui_lang, native_lang, stats) VALUES (1, 'a', 'green', 'en', 'en', '{}')");
  return db;
}

test("the first award creates the row and reports no level-up", async () => {
  const db = await seeded();
  const r = await addCharacterXp(db, 1, "mia", 30);
  assert.deepEqual(r, { xp: 30, level: 0, leveledUp: false });
  const rel = await relationshipFor(db, 1, "mia");
  assert.equal(rel?.character_id, "mia");
  assert.equal(rel?.xp, 30);
  assert.equal(rel?.seen, 0);
  assert.match(rel!.updated_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});

test("awards add up and the level follows the thresholds, notifying only the award that crosses one", async () => {
  const db = await seeded();
  await addCharacterXp(db, 1, "mia", 40);
  const crossing = await addCharacterXp(db, 1, "mia", xpForLevel(1) - 40);
  assert.deepEqual(crossing, { xp: xpForLevel(1), level: 1, leveledUp: true });
  // one row, not two: the upsert accumulates
  assert.equal((await listRelationships(db, 1)).length, 1);
  assert.deepEqual(await addCharacterXp(db, 1, "mia", 5), { xp: xpForLevel(1) + 5, level: 1, leveledUp: false });
});

test("nothing is awarded for zero or a bad amount", async () => {
  const db = await seeded();
  assert.equal(await addCharacterXp(db, 1, "mia", 0), null);
  assert.equal(await addCharacterXp(db, 1, "mia", -5), null);
  assert.deepEqual(await listRelationships(db, 1), [], "no empty relationship row");
});

test("relationships are per profile and per character", async () => {
  const db = await seeded();
  await db.execute("INSERT INTO profiles(id, name, color, ui_lang, native_lang, stats) VALUES (2, 'b', 'red', 'en', 'en', '{}')");
  await addCharacterXp(db, 1, "mia", 10);
  await addCharacterXp(db, 1, "custom:t-1", 20);
  await addCharacterXp(db, 2, "mia", 70);
  assert.deepEqual((await listRelationships(db, 1)).map((r) => [r.character_id, r.xp]), [["custom:t-1", 20], ["mia", 10]]);
  assert.equal((await relationshipFor(db, 2, "mia"))?.xp, 70);
  assert.equal(await relationshipFor(db, 1, "nora"), null);
  assert.deepEqual((await listRelationships(db, 3)).length, 0);
});

test("the seen cursor moves forward only", async () => {
  const db = await seeded();
  await addCharacterXp(db, 1, "mia", 60);
  await markMomentsSeen(db, 1, "mia", 2);
  assert.equal((await relationshipFor(db, 1, "mia"))?.seen, 2);
  await markMomentsSeen(db, 1, "mia", 1);
  assert.equal((await relationshipFor(db, 1, "mia"))?.seen, 2, "never backwards");
  await markMomentsSeen(db, 1, "mia", 0);
  assert.equal((await relationshipFor(db, 1, "mia"))?.seen, 2);
  await markMomentsSeen(db, 1, "nora", 3);
  assert.equal(await relationshipFor(db, 1, "nora"), null, "no row, nothing to mark");
});
