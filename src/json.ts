// Pure, so node tests can exercise the lenient reply parsing without importing src/ai.ts (which touches window/Tauri
// at module load). Used by ai.ts's loose fallbacks and by src/turnScore.test.ts.
/** Pulls the JSON object out of replies wrapped in ```json fences or prose. */
export function extractJson(text: string): unknown {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON object in the reply");
  return JSON.parse(text.slice(a, b + 1));
}
