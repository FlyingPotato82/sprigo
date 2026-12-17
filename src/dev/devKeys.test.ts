import { test } from "node:test";
import assert from "node:assert/strict";
import { DEV_KEY_BACKUP_PREFIX, DEV_KEY_PREFIX, restoreDevKeys, stashDevKeys, type KeyStorage } from "./devKeys.ts";

function memoryStorage(seed: Record<string, string> = {}): KeyStorage {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k)! : null; },
    setItem(k, v) { map.set(k, v); },
    removeItem(k) { map.delete(k); },
  };
}

test("stash hides only the named keys and restore brings them back untouched", () => {
  const s = memoryStorage({
    [`${DEV_KEY_PREFIX}openai`]: "sk-keep",
    [`${DEV_KEY_PREFIX}elevenlabs`]: "xi-keep",
    "sprigo.theme": "dark",
  });
  stashDevKeys(["openai"], s);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}openai`), null);
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), "sk-keep");
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}elevenlabs`), "xi-keep");
  assert.equal(s.getItem("sprigo.theme"), "dark");

  // Reloading the no-key scenario must not overwrite the backup with nothing.
  stashDevKeys(["openai"], s);
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), "sk-keep");

  restoreDevKeys(s);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}openai`), "sk-keep");
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), null);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}elevenlabs`), "xi-keep");
});

test("restore keeps a key saved while inside the no-key scenario", () => {
  const s = memoryStorage({
    [`${DEV_KEY_BACKUP_PREFIX}openai`]: "sk-old",
    [`${DEV_KEY_PREFIX}openai`]: "sk-new",
  });
  restoreDevKeys(s);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}openai`), "sk-new");
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), null);
});

test("stashing several keys and restoring leaves unrelated keys alone", () => {
  const s = memoryStorage({
    [`${DEV_KEY_PREFIX}openai`]: "a",
    [`${DEV_KEY_PREFIX}elevenlabs`]: "b",
    "sprigo.devkey.other": "c",
  });
  stashDevKeys(["openai", "elevenlabs"], s);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}openai`), null);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}elevenlabs`), null);
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), "a");
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}elevenlabs`), "b");
  restoreDevKeys(s);
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}openai`), "a");
  assert.equal(s.getItem(`${DEV_KEY_PREFIX}elevenlabs`), "b");
  assert.equal(s.getItem("sprigo.devkey.other"), "c");
  assert.equal(s.getItem(`${DEV_KEY_BACKUP_PREFIX}openai`), null);
});
