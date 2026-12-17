import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIO_PARAM, devScenarioSuffix, isValidScenarioSlug, readScenario } from "./scenario.ts";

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
