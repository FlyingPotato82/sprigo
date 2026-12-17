// Dev-only: browser-preview provider keys live in localStorage (`sprigo.devkey.<provider>`).
// A no-key scenario hides them under `sprigo.devkey-backup.<provider>` and the next scenario install restores them,
// so visiting ai-nokey or tts-nokey never destroys a key the developer saved in the browser preview.
export const DEV_KEY_PREFIX = "sprigo.devkey.";
export const DEV_KEY_BACKUP_PREFIX = "sprigo.devkey-backup.";

export type KeyStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

const keysOf = (storage: KeyStorage) => {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null) keys.push(k);
  }
  return keys;
};

/** Hides the named preview keys for a no-key scenario; a second call without a key in place keeps the backup. */
export function stashDevKeys(names: string[], storage: KeyStorage) {
  for (const name of names) {
    const key = DEV_KEY_PREFIX + name;
    const value = storage.getItem(key);
    if (value === null) continue;
    storage.setItem(DEV_KEY_BACKUP_PREFIX + name, value);
    storage.removeItem(key);
  }
}

/** Restores hidden keys when leaving a no-key scenario. A key saved while in the scenario wins over the backup. */
export function restoreDevKeys(storage: KeyStorage) {
  for (const key of keysOf(storage)) {
    if (!key.startsWith(DEV_KEY_BACKUP_PREFIX)) continue;
    const name = key.slice(DEV_KEY_BACKUP_PREFIX.length);
    const base = DEV_KEY_PREFIX + name;
    const backup = storage.getItem(key);
    if (backup !== null && storage.getItem(base) === null) storage.setItem(base, backup);
    storage.removeItem(key);
  }
}
