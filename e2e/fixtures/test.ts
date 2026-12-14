// Shared Playwright base (#233): the feedback API host is never contacted from a test run. This auto fixture
// aborts it for every spec; a spec that needs the API mocks it in the test body, and Playwright matches the
// last route registered first, so that mock wins over this abort.
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";
export type { Locator, Page } from "@playwright/test";

const FEEDBACK_API = "https://sprigo.mehmetozer.dev";

export const test = base.extend<{ noFeedbackApi: void }>({
  noFeedbackApi: [async ({ page }, use) => {
    await page.route(`${FEEDBACK_API}/**`, (route) => route.abort());
    await use();
  }, { auto: true }],
});
