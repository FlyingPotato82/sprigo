import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS, SCENARIOS } from "./registry.ts";
import { isValidScenarioSlug, readScenario } from "./scenario.ts";

test("scenario ids are unique", () => {
  const ids = SCENARIOS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("scenario slugs are valid and selectable by URL", () => {
  for (const s of SCENARIOS) {
    assert.ok(isValidScenarioSlug(s.id), `invalid slug: ${s.id}`);
    assert.equal(readScenario(`?scenario=${s.id}`), s.id);
  }
});

test("groups are well formed", () => {
  const groupIds = GROUPS.map((g) => g.id);
  assert.equal(new Set(groupIds).size, groupIds.length);
  for (const g of GROUPS) {
    assert.ok(g.label.trim().length > 0, `group ${g.id} has a label`);
    assert.ok(SCENARIOS.some((s) => s.group === g.id), `group ${g.id} is non-empty`);
  }
  for (const s of SCENARIOS) {
    assert.ok(groupIds.includes(s.group), `unknown group ${s.group} on ${s.id}`);
    assert.ok(s.label.trim().length > 0, `scenario ${s.id} has a label`);
    assert.ok(s.hint.trim().length > 0, `scenario ${s.id} has a hint`);
    if (s.pending) assert.ok(s.pending.trim().length > 0, `scenario ${s.id} has a pending milestone`);
  }
  // M2 implements progress/drops/course; the rest stay marked pending until their milestone lands.
  for (const s of SCENARIOS) {
    const implementedNow = /^(progress|drops|course)-/.test(s.id);
    assert.equal(!!s.pending, !implementedNow, `${s.id} pending must match its milestone`);
  }
});
