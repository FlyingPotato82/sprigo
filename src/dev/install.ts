// Dev-only boot hook (browser preview): reads the scenario, installs the fetch shim, opens (migrates) its namespaced
// DB, seeds the preset on the first open, or prepares a boot-error scenario (real future/corrupt DB, or the
// locked/unreachable override). The store awaits devReady() before opening the DB, so rendering starts first.
import { parseCourse, type Course } from "../course";
import * as db from "../db";
import { restoreDevKeys, stashDevKeys } from "./devKeys";
import { behaviorForScenario, installNetShim } from "./netShim";
import { setBootError } from "./overrides";
import { SCENARIOS } from "./registry";
import { devScenarioSuffix, readScenario } from "./scenario";
import { applyScenario, isDevDbEmpty } from "./seeds";
import type { ScenarioId } from "./registry";

const BUNDLED = import.meta.glob<string>("../../courses/*.{yml,yaml}", { query: "?raw", import: "default", eager: true });

function loadCourses(): Course[] {
  const courses: Course[] = [];
  for (const [path, text] of Object.entries(BUNDLED)) {
    try {
      courses.push(parseCourse(text, path.split("/").pop()!));
    } catch (e) {
      console.warn(`[dev] skipping course ${path}`, e);
    }
  }
  return courses;
}

async function safeOpen(): Promise<boolean> {
  try {
    // Memoized: the store's boot effect reuses this same handle. A failure is left to the store's error screen.
    await db.openDb();
    return true;
  } catch {
    return false; // the store boot effect surfaces boot errors
  }
}

/** A minimal SQLite file with a schema version newer than the app supports, base64-encoded like browserDb's saves. */
async function futureDbBase64(): Promise<string> {
  const [{ default: init }, { default: wasm }] = await Promise.all([import("sql.js"), import("sql.js/dist/sql-wasm.wasm?url")]);
  const SQL = await init({ locateFile: () => wasm });
  const d = new SQL.Database();
  d.run("PRAGMA user_version = 999999");
  const bytes = d.export();
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  d.close();
  return btoa(s);
}

/** Boot presets that fail before any profile exists: real stored bytes, or the Tauri-only error classes via override. */
async function installBootScenario(id: ScenarioId): Promise<void> {
  const key = "sprigo.devdb" + devScenarioSuffix();
  if (id === "boot-future") {
    localStorage.setItem(key, await futureDbBase64());
  } else if (id === "boot-corrupt") {
    localStorage.setItem(key, btoa("this is not a sprgo database ".repeat(20)));
  } else if (id === "boot-locked") {
    setBootError({ kind: "locked", detail: "Test Mac" });
  } else if (id === "boot-unreachable") {
    setBootError({ kind: "unreachable", detail: "/Volumes/Offline/Sprigo" });
  }
}

/** Preview keys hidden (not deleted) by the no-key presets; see src/dev/devKeys.ts. */
const HIDDEN_DEV_KEYS: Partial<Record<ScenarioId, string[]>> = {
  "ai-nokey": ["openai"],
  "tts-nokey": ["elevenlabs"],
};

export async function devInstall(): Promise<void> {
  if (db.isWeb) return; // standalone web edition keeps its own IndexedDB; never seed it from the dev tool
  restoreDevKeys(localStorage); // keys hidden by a previous no-key scenario come back when leaving it
  const scenario = readScenario();
  const def = scenario ? SCENARIOS.find((s) => s.id === scenario) : undefined;
  if (!def) {
    await safeOpen();
    return;
  }
  const hidden = HIDDEN_DEV_KEYS[def.id];
  if (hidden) stashDevKeys(hidden, localStorage);
  if (def.group === "boot") {
    installNetShim(behaviorForScenario(def.id));
    await installBootScenario(def.id);
    return;
  }
  // Open/seed before installing the shim: sql.js loads its wasm through fetch, and net-offline rejects everything.
  if (!(await safeOpen())) return;
  try {
    const sql = await db.sqlHandle();
    if (await isDevDbEmpty(sql)) await applyScenario(sql, loadCourses(), def.id);
  } catch (e) {
    console.warn("[dev] scenario seed failed", e);
  }
  installNetShim(behaviorForScenario(def.id));
}

let ready: Promise<void> | null = null;

/** Runs the dev install once; the store awaits this before opening the DB (render starts first, no blank page). */
export function devReady(): Promise<void> {
  return (ready ??= devInstall());
}
