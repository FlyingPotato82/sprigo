import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEV_PANEL_PARAM, SCENARIO_PARAM, SCENARIO_SLUG, devScenarioSuffix, isValidScenarioSlug, readDevPanel, readScenario } from "./scenario.ts";

test("reads a valid scenario slug", () => {
  assert.equal(SCENARIO_PARAM, "scenario");
  assert.equal(readScenario("?scenario=progress-new"), "progress-new");
  assert.equal(readScenario("?foo=1&scenario=ai-ok&bar=2"), "ai-ok");
  assert.equal(readScenario("?scenario=a"), "a");
});

test("absent and none mean the plain dev DB", () => {
  assert.equal(readScenario(""), null);
  assert.equal(readScenario("?foo=1"), null);
  assert.equal(readScenario("?scenario="), null);
  assert.equal(readScenario("?scenario=none"), null);
  assert.equal(devScenarioSuffix(""), "");
  assert.equal(devScenarioSuffix("?scenario=none"), "");
});

test("invalid slugs fall back to the plain dev DB", () => {
  for (const bad of ["Bad", "with space", "-leading", "has_underscore", "a".repeat(32), "a/b", "x".repeat(100)]) {
    assert.equal(readScenario(`?scenario=${encodeURIComponent(bad)}`), null);
    assert.equal(devScenarioSuffix(`?scenario=${encodeURIComponent(bad)}`), "");
    assert.equal(isValidScenarioSlug(bad), false);
  }
});

test("slug validation boundaries", () => {
  assert.equal(isValidScenarioSlug("none"), false);
  assert.equal(isValidScenarioSlug("a"), true);
  assert.equal(isValidScenarioSlug("a".repeat(31)), true);
  assert.equal(isValidScenarioSlug("a".repeat(32)), false);
  assert.equal(isValidScenarioSlug("progress-new"), true);
  assert.equal(isValidScenarioSlug("a-b9"), true);
  assert.equal(isValidScenarioSlug("-a"), false);
});

test("suffix namespaces the localStorage key", () => {
  assert.equal(devScenarioSuffix("?scenario=progress-new"), ":progress-new");
  assert.equal(devScenarioSuffix("?scenario=boot-future"), ":boot-future");
});

test("an invalid slug warns only once", () => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(String(args[0])); };
  try {
    assert.equal(readScenario("?scenario=Bad Slug"), null);
    assert.equal(readScenario("?scenario=Bad Slug"), null);
    assert.equal(devScenarioSuffix("?scenario=Bad Slug"), "");
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = original;
  }
});

test("db.ts inlines the same slug regex as scenario.ts", () => {
  const source = readFileSync(new URL("../db.ts", import.meta.url), "utf8");
  const matches = source.split(SCENARIO_SLUG.toString()).length - 1;
  assert.equal(matches, 1, "src/db.ts has exactly one copy of the SLUG regex");
});

test("devpanel param is read from the query string only", () => {
  assert.equal(DEV_PANEL_PARAM, "devpanel");
  assert.equal(readDevPanel("?devpanel=1"), true);
  assert.equal(readDevPanel("?scenario=progress-new&devpanel=1"), true);
  assert.equal(readDevPanel("?devpanel=0"), false);
  assert.equal(readDevPanel("?devpanel=true"), false);
  assert.equal(readDevPanel(""), false);
});
