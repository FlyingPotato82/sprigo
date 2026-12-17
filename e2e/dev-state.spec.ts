// Browser-dev only: the dev panel host must never block the app's own chrome.
import { expect, test } from "./fixtures/test";
import { mockOllama } from "./mockAi";

test.beforeEach(async ({ page }) => {
  await mockOllama(page);
  await page.clock.setFixedTime(new Date("2026-06-15T10:00:00"));
});

test("the dev panel host leaves the rail drops chip clickable at 1280x720", async ({ page }) => {
  await page.goto("/?scenario=drops-rich");
  const chip = page.locator(".rail-card .stat-strip").getByRole("button", { name: /About drops/ });
  await expect(chip).toBeVisible();
  // The panel host is mounted: its shortcut opens the panel, Escape closes it again.
  await page.keyboard.press("Control+Shift+D");
  await expect(page.locator("#dev-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#dev-panel")).toBeHidden();
  // With the panel closed nothing overlaps the rail: the drops chip opens its sheet.
  await chip.click();
  await expect(page.locator(".sheet").getByRole("heading", { name: "About drops" })).toBeVisible();
});
