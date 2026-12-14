// macOS and Windows file systems ignore case, Linux does not: two files that differ only in case build on the
// Linux CI and break the macOS and Windows release builds (v1.19.0: Feedback.tsx next to feedback.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
}

test("no two files differ only in case", () => {
  const root = new URL("..", import.meta.url).pathname;
  for (const dir of ["src", "courses", "e2e"]) {
    const seen = new Map<string, string>();
    for (const f of files(join(root, dir))) {
      const key = f.replace(/\.(tsx?|jsx?)$/, "").toLowerCase();
      const other = seen.get(key);
      assert.ok(!other, `${other} and ${f} differ only in case or extension`);
      seen.set(key, f);
    }
  }
});
