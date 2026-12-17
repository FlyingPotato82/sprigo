// Dev-only boot hook (browser preview): reads the scenario, opens (migrates) its namespaced DB and seeds a
// progress/drops/course scenario on the first open. The fetch shim and boot-error override arrive in M3.
import { parseCourse, type Course } from "../course";
import * as db from "../db";
import { SCENARIOS } from "./registry";
import { readScenario } from "./scenario";
import { applyScenario, isDevDbEmpty } from "./seeds";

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

export async function devInstall(): Promise<void> {
  if (db.isWeb) return; // standalone web edition keeps its own IndexedDB; never seed it from the dev tool
  const scenario = readScenario();
  try {
    // Memoized: the store's boot effect reuses this same handle. A failure is left to the store's error screen.
    await db.openDb();
  } catch {
    return; // the store boot effect surfaces boot errors
  }
  if (!scenario) return;
  const def = SCENARIOS.find((s) => s.id === scenario);
  if (!def) return;
  try {
    const sql = await db.sqlHandle();
    if (!(await isDevDbEmpty(sql))) return;
    await applyScenario(sql, loadCourses(), def.id);
  } catch (e) {
    console.warn("[dev] scenario seed failed", e);
  }
}

let ready: Promise<void> | null = null;

/** Runs the dev install once; the store awaits this before opening the DB (render starts first, no blank page). */
export function devReady(): Promise<void> {
  return (ready ??= devInstall());
}
