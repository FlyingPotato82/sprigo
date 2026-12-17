// Browser-dev only: scenario isolation, the dev panel and its in-browser fetch shim. No mockOllama route here:
// ?scenario= pages answer AI calls from the in-browser shim (src/dev/netShim.ts).
import { expect, test } from "./fixtures/test";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-15T10:00:00"));
});

const devdbKeys = (page: import("@playwright/test").Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sprigo.devdb")).sort());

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

test("scenario isolation: none, no param and an invalid slug share the plain dev DB", async ({ page }) => {
  const warnings: string[] = [];
  page.on("console", (m) => { if (m.type() === "warning" && m.text().includes("ignoring invalid scenario")) warnings.push(m.text()); });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
  const plain = await page.evaluate(() => localStorage.getItem("sprigo.devdb"));
  expect(plain).toBeTruthy();
  for (const path of ["/?scenario=none", "/?scenario=Not_A_Slug"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("sprigo.devdb")), path).toBe(plain);
    expect(await devdbKeys(page), path).toEqual(["sprigo.devdb"]);
  }
  expect(warnings, "invalid slug warns once").toHaveLength(1);
});

test("no-key scenarios hide preview keys and restore them when leaving", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("sprigo.devkey.openai", "sk-keep"));
  await page.goto("/?scenario=ai-nokey");
  await expect(page.locator(".app")).toBeVisible();
  const hidden = await page.evaluate(() => ({
    key: localStorage.getItem("sprigo.devkey.openai"),
    backup: localStorage.getItem("sprigo.devkey-backup.openai"),
  }));
  expect(hidden).toEqual({ key: null, backup: "sk-keep" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create your profile" })).toBeVisible();
  expect(await page.evaluate(() => ({
    key: localStorage.getItem("sprigo.devkey.openai"),
    backup: localStorage.getItem("sprigo.devkey-backup.openai"),
  }))).toEqual({ key: "sk-keep", backup: null });
});

test("?scenario=progress-streak seeds a 30-day streak in its own DB", async ({ page }) => {
  await page.goto("/?scenario=progress-streak");
  await expect(page.locator(".app")).toBeVisible();
  const strip = page.locator(".rail-card .stat-strip");
  await expect(strip.getByRole("button", { name: /30 days/ })).toBeVisible();
  await expect(strip).toContainText("30");
  expect(await devdbKeys(page)).toEqual(["sprigo.devdb:progress-streak"]);
});

test("?scenario=drops-empty opens the out-of-drops sheet without onboarding", async ({ page }) => {
  await page.goto("/?scenario=drops-empty");
  await expect(page.locator(".app")).toBeVisible();
  await expect(page.locator(".sheet-scrim.open")).toBeHidden();
  await page.locator(".node.current .node-btn").first().click();
  const sheet = page.locator(".sheet");
  await expect(sheet.getByRole("heading", { name: "You're out of drops" })).toBeVisible();
  await expect(sheet.getByText("Set up an AI provider")).toHaveCount(0);
});

test("boot scenarios show the real error screens", async ({ page }) => {
  await page.goto("/?scenario=boot-future");
  await expect(page.getByRole("heading", { name: "This data is from a newer version" })).toBeVisible();
  await page.goto("/?scenario=boot-corrupt");
  await expect(page.getByRole("heading", { name: "Sprigo couldn't open your data" })).toBeVisible();
  await expect(page.locator(".boot-detail")).toContainText("file is not a database");
  await page.goto("/?scenario=boot-locked");
  await expect(page.getByRole("heading", { name: "Your data is open on Test Mac" })).toBeVisible();
  await page.goto("/?scenario=boot-unreachable");
  await expect(page.getByRole("heading", { name: "Can't reach the data folder" })).toBeVisible();
  await expect(page.locator(".boot-detail")).toContainText("/Volumes/Offline/Sprigo");
});

test("?scenario=ai-ok generates a lesson from the in-browser shim (no network)", async ({ page }) => {
  let hits = 0;
  await page.route("http://localhost:11434/**", (route) => { hits++; return route.abort(); });
  await page.goto("/?scenario=ai-ok");
  await expect(page.locator(".app")).toBeVisible();
  await page.locator(".node.current .node-btn").first().click();
  const lesson = page.getByRole("dialog", { name: "Lesson" });
  await expect(lesson).toBeVisible();
  await expect(lesson).toContainText("hola", { timeout: 10000 });
  expect(hits).toBe(0);
});

test("?scenario=ai-error shows the lesson failure screen", async ({ page }) => {
  await page.goto("/?scenario=ai-error");
  await expect(page.locator(".app")).toBeVisible();
  await page.locator(".node.current .node-btn").first().click();
  const lesson = page.getByRole("dialog", { name: "Lesson" });
  await expect(lesson.getByRole("alert")).toContainText("Lesson could not be generated", { timeout: 15000 });
});

test("?scenario=ai-nokey answers the 401 locally without contacting a cloud host", async ({ page }) => {
  let cloud = 0;
  await page.route("https://api.openai.com/**", (route) => { cloud++; return route.abort(); });
  await page.goto("/?scenario=ai-nokey");
  await expect(page.locator(".app")).toBeVisible();
  await page.locator(".node.current .node-btn").first().click();
  const lesson = page.getByRole("dialog", { name: "Lesson" });
  await expect(lesson.getByRole("alert")).toContainText("Incorrect API key provided", { timeout: 10000 });
  expect(cloud).toBe(0);
});

test("net toggle takes effect on the next call without reload", async ({ page }) => {
  await page.goto("/?scenario=net-online");
  await expect(page.locator(".app")).toBeVisible();
  await page.keyboard.press("Control+Shift+D");
  const panel = page.locator("#dev-panel");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "offline", exact: true }).click();
  await panel.getByRole("button", { name: "Close panel" }).click();
  await expect(panel).toBeHidden();
  await page.locator(".node.current .node-btn").first().click();
  const lesson = page.getByRole("dialog", { name: "Lesson" });
  await expect(lesson.getByRole("alert")).toContainText("offline", { timeout: 10000 });
  await page.keyboard.press("Control+Shift+D");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "ok", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(lesson).toBeVisible(); // Escape closed only the panel, not the lesson underneath
  await lesson.getByRole("button", { name: "Try again" }).click();
  await expect(lesson).toContainText("hola", { timeout: 10000 });
});

test("panel quick controls change language, theme and text size live", async ({ page }) => {
  await page.goto("/?scenario=progress-new");
  await expect(page.locator(".app")).toBeVisible();
  await page.keyboard.press("Control+Shift+D");
  const panel = page.locator("#dev-panel");
  await panel.getByRole("button", { name: "dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await panel.getByRole("button", { name: "130%", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom)).toBe("1.3");
  await panel.getByLabel("High contrast").check();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await panel.getByLabel("Readable font").check();
  await expect(page.locator("html")).toHaveAttribute("data-font", "readable");
  await panel.getByLabel("Reduce motion").check();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await panel.getByLabel("UI language").selectOption("tr");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sprigo.uiLang"))).toBe("tr");
});

test("?devpanel=1 opens the panel on load and keeps it and the hash route across reload and scenario switch", async ({ page }) => {
  await page.goto("/?scenario=progress-new&devpanel=1#practice");
  await expect(page.locator(".app")).toBeVisible();
  const panel = page.locator("#dev-panel");
  await expect(panel).toBeVisible();
  await expect(page.getByRole("heading", { name: "Practice Hub" })).toBeVisible();

  await page.reload();
  await expect(page.locator(".app")).toBeVisible();
  await expect(panel).toBeVisible();
  await expect(page.getByRole("heading", { name: "Practice Hub" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("devpanel")).toBe("1");

  await panel.locator('button[title="drops-rich"]').click();
  await page.waitForURL(/scenario=drops-rich/);
  const after = new URL(page.url());
  expect(after.searchParams.get("scenario")).toBe("drops-rich");
  expect(after.searchParams.get("devpanel")).toBe("1");
  expect(after.hash).toBe("#practice");
  await expect(page.locator(".app")).toBeVisible();
  await expect(page.locator("#dev-panel")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Practice Hub" })).toBeVisible();
});

test("Alt+Shift+D and window.sprigoDev open the panel", async ({ page }) => {
  await page.goto("/?scenario=progress-new#learn");
  await expect(page.locator(".app")).toBeVisible();
  const panel = page.locator("#dev-panel");
  await expect(panel).toBeHidden();
  await page.keyboard.press("Alt+Shift+D");
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await page.waitForFunction(() => !!(window as any).sprigoDev);
  await page.evaluate(() => (window as any).sprigoDev.open());
  await expect(panel).toBeVisible();
  await page.evaluate(() => (window as any).sprigoDev.close());
  await expect(panel).toBeHidden();
  await page.evaluate(() => (window as any).sprigoDev.toggle());
  await expect(panel).toBeVisible();
});
