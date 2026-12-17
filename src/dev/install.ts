// Dev-only boot hook (browser preview). M1: read the scenario and open (migrate) its namespaced DB before
// first render. Scenario seeding arrives in M2; the fetch shim and boot-error override in M3.
import * as db from "../db";
import { readScenario } from "./scenario";

export async function devInstall(): Promise<void> {
  readScenario();
  try {
    // Memoized: the store's boot effect reuses this same handle. A failure is left to the store's error screen.
    await db.openDb();
  } catch {
    /* the store boot effect surfaces boot errors */
  }
}
