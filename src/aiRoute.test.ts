import { test } from "node:test";
import assert from "node:assert/strict";
import { aiBaseURL, aiRoute } from "./aiRoute.ts";

const phone = { origin: "https://mac-mini.tailnet.ts.net:8443", ollama: "https://mac-mini.tailnet.ts.net:8443/ollama" };

test("a cloud provider on the phone goes through the desktop relay", () => {
  assert.equal(aiRoute("openrouter", true, "phone"), "relay");
  assert.equal(aiRoute("openai", true, "phone"), "relay");
  assert.equal(aiRoute("anthropic", true, "phone"), "relay");
  assert.equal(aiRoute("gemini", true, "phone"), "relay");
  assert.equal(
    aiBaseURL({ route: "relay", baseURL: "https://openrouter.ai/api/v1", fallback: "https://openrouter.ai/api/v1", ...phone }),
    "https://mac-mini.tailnet.ts.net:8443/ai",
  );
});

test("Ollama on the phone keeps its own proxy", () => {
  assert.equal(aiRoute("ollama", false, "phone"), "local");
  assert.equal(
    aiBaseURL({ route: "local", baseURL: "http://localhost:11434", fallback: "http://localhost:11434", ...phone }),
    "https://mac-mini.tailnet.ts.net:8443/ollama",
  );
});

test("the desktop, the web build and the browser preview call the provider themselves", () => {
  for (const mode of ["desktop", "web", "browser"] as const) {
    assert.equal(aiRoute("openrouter", true, mode), "direct");
    assert.equal(aiRoute("ollama", false, mode), "direct");
  }
  // The saved address wins, its provider default fills in when it is empty, and trailing slashes are trimmed.
  assert.equal(
    aiBaseURL({ route: "direct", baseURL: "https://openrouter.ai/api/v1/", fallback: "https://openrouter.ai/api/v1", ...phone }),
    "https://openrouter.ai/api/v1",
  );
  assert.equal(
    aiBaseURL({ route: "direct", baseURL: "", fallback: "https://api.anthropic.com/v1", ...phone }),
    "https://api.anthropic.com/v1",
  );
});
