// Browser-dev scenario selection (`?scenario=<slug>`). Pure helpers so node --test can exercise them.
// This is the tested source of truth for the slug rule; src/db.ts keeps its own inline copy so the
// production bundle never imports anything from src/dev/.
export const SCENARIO_PARAM = "scenario";
export const SCENARIO_NONE = "none";
export const DEV_PANEL_PARAM = "devpanel";
export const SCENARIO_SLUG = /^[a-z0-9][a-z0-9-]{0,30}$/;
const warned = new Set<string>();

/** True for a valid scenario slug: lowercase ascii letters, digits and dashes, 1–31 chars, not the reserved "none". */
export function isValidScenarioSlug(raw: string): boolean {
  return raw !== SCENARIO_NONE && SCENARIO_SLUG.test(raw);
}

/** The scenario slug from a query string, or null for absent, `none`, or an invalid slug (invalid warns once per slug). */
export function readScenario(search: string = location.search): string | null {
  const raw = new URLSearchParams(search).get(SCENARIO_PARAM);
  if (!raw || raw === SCENARIO_NONE) return null;
  if (!SCENARIO_SLUG.test(raw)) {
    if (!warned.has(raw)) {
      warned.add(raw);
      console.warn(`[dev] ignoring invalid scenario "${raw}"`);
    }
    return null;
  }
  return raw;
}

/** localStorage key suffix for the isolated browser-dev DB: `":<slug>"` or `""` for the plain dev DB. */
export function devScenarioSuffix(search: string = location.search): string {
  const slug = readScenario(search);
  return slug ? `:${slug}` : "";
}

/** True when `?devpanel=1` is present in the query string (opens the dev panel on load; hash routes are separate). */
export function readDevPanel(search: string = location.search): boolean {
  return new URLSearchParams(search).get(DEV_PANEL_PARAM) === "1";
}
