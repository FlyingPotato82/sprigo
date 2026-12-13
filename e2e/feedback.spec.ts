// #233: feedback and surveys in the dev build, with the Castra API mocked. The real Worker is not deployed yet, so
// these tests pin the client side of the contract documented in src/feedback.ts.
import { expect, test, type Page } from "./fixtures/test";
import { mockOllama } from "./mockAi";

const API = "https://sprigo.mehmetozer.dev";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST" };
const json = (body: unknown, status = 200) => ({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });

const SURVEY = {
  id: 7,
  question_json: JSON.stringify({ en: "How is Sprigo going?", tr: "Sprigo nasıl gidiyor?" }),
  options_json: JSON.stringify({ en: ["Great", "Fine", "Rough"], tr: ["Harika", "İyi", "Zor"] }),
  allow_comment: 1,
};

/** The feedback API: surveys answered from `survey`, writes collected in `sent`, survey checks counted by `checks`. */
async function mockFeedback(page: Page, { survey }: { survey?: typeof SURVEY } = {}) {
  const sent: { path: string; body: any }[] = [];
  let checks = 0;
  await page.route(`${API}/**`, async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (req.method() === "GET" && path === "/api/surveys") {
      checks += 1;
      return route.fulfill(json({ data: survey ? [survey] : [] }));
    }
    sent.push({ path, body: req.postDataJSON() });
    return route.fulfill(json({ data: { id: 1 } }, 201));
  });
  return { sent, checks: () => checks };
}

test.beforeEach(async ({ page }) => {
  await mockOllama(page);
  // Mid-year, so the Year in Review deck never opens over the test (app.spec does the same).
  await page.clock.setFixedTime(new Date("2026-06-15T10:00:00"));
});

/** First run: create a profile learning Spanish and save the mocked local model; lands on Settings. */
async function onboard(page: Page) {
  await page.goto("/");
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("First course").selectOption("es");
  await page.getByRole("button", { name: "Create profile" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Ollama found on this Mac")).toBeVisible();
  await sheet.getByRole("radio", { name: /Ollama/ }).click();
  await expect(sheet.getByLabel(/Model/)).toHaveValue("mock:latest");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await sheet.getByRole("button", { name: "Cancel" }).click();
}

test("Send posts the feedback once and shows the thank-you state", async ({ page }) => {
  const api = await mockFeedback(page);
  await onboard(page);
  await page.getByRole("tab", { name: "Privacy & data" }).click();
  await page.getByRole("button", { name: "Write" }).click();

  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "Bug" }).click();
  const text = sheet.getByLabel(/What would make Sprigo better/);
  await expect(sheet.getByText("0/2000")).toBeVisible();
  await text.fill("The path jumps when I switch levels.");
  await expect(sheet.getByText("36/2000")).toBeVisible();
  await sheet.getByRole("button", { name: "Send", exact: true }).click();

  await expect(sheet.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  expect(api.sent).toHaveLength(1);
  expect(api.sent[0].path).toBe("/api/feedback");
  expect(api.sent[0].body).toMatchObject({
    kind: "bug",
    body: "The path jumps when I switch levels.",
    app_version: "web", // the browser preview: only the desktop shell knows its version
    locale: "en",
  });
  expect(api.sent[0].body.platform).toMatch(/^(macos|windows|linux|unknown)$/);
});

test("an active survey shows once, answers with the picked option, and stays done", async ({ page }) => {
  const api = await mockFeedback(page, { survey: SURVEY });
  await onboard(page);
  await page.getByRole("button", { name: "Learn" }).click();

  const card = page.getByRole("region", { name: "A quick question" });
  await expect(card.getByText("How is Sprigo going?")).toBeVisible();
  expect(api.checks()).toBe(1);
  await card.getByRole("radio", { name: "Great" }).click();
  await card.getByLabel("Anything to add? (Optional)").fill("More stories, please.");
  await card.getByRole("button", { name: "Send answer" }).click();

  await expect(card).toHaveCount(0);
  expect(api.sent).toHaveLength(1);
  expect(api.sent[0].path).toBe("/api/survey_responses");
  expect(api.sent[0].body).toMatchObject({ survey_id: 7, option: "Great", comment: "More stories, please.", app_version: "web" });

  // A new session asks again, and the stored id keeps the card away.
  await page.reload();
  await expect(page.getByText("Greetings & Introductions")).toBeVisible();
  await expect(page.getByRole("region", { name: "A quick question" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("sprigo.surveys.done"))).toBe('["7"]');
});

test("Not now dismisses the survey for good", async ({ page }) => {
  const api = await mockFeedback(page, { survey: SURVEY });
  await onboard(page);
  await page.getByRole("button", { name: "Learn" }).click();

  const card = page.getByRole("region", { name: "A quick question" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Not now" }).click();
  await expect(card).toHaveCount(0);
  expect(api.sent).toHaveLength(0); // dismissing sends nothing

  await page.reload();
  await expect(page.getByText("Greetings & Introductions")).toBeVisible();
  await expect(page.getByRole("region", { name: "A quick question" })).toHaveCount(0);
});

test("with the survey check off, the cached survey is dropped and a later session asks nothing", async ({ page }) => {
  const api = await mockFeedback(page, { survey: SURVEY });
  await onboard(page);
  const before = api.checks(); // the first session is on by default, so it may already have asked once
  await page.getByRole("tab", { name: "Privacy & data" }).click();
  const toggle = page.getByRole("switch", { name: "Check for surveys" });
  await expect(toggle).toHaveAttribute("aria-checked", "true"); // on by default
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  // The survey this session already fetched is dropped: no card, and no second request for it.
  await page.getByRole("button", { name: "Learn" }).click();
  await expect(page.getByText("Greetings & Introductions")).toBeVisible();
  await expect(page.getByRole("region", { name: "A quick question" })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(api.checks()).toBe(before);

  await page.reload(); // a new session on the Learn screen, where the stored opt-out is read
  await expect(page.getByText("Greetings & Introductions")).toBeVisible();
  await expect(page.getByRole("region", { name: "A quick question" })).toHaveCount(0);
  await page.waitForTimeout(300); // the check, if it were made, would already be on the wire
  expect(api.checks()).toBe(before);
});
