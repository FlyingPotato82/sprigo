// Where an AI call goes (tested by src/aiRoute.test.ts). On the phone companion a cloud provider's calls go through
// the desktop (src-tauri/src/companion.rs `/ai`), which owns the keychain key: the phone has no key, and must never
// get one. Ollama keeps its own `/ollama` proxy; the desktop and the standalone web build are unchanged.

/** desktop: the Tauri app; phone: the companion served over Tailscale; web: the standalone web build; browser: dev preview. */
export type AiMode = "desktop" | "phone" | "web" | "browser";

/** `relay`: the phone borrows the desktop's provider and key; `local`: the phone's Ollama proxy; `direct`: this
 *  browser/webview calls the provider itself, with its own key. */
export type AiRoute = "relay" | "local" | "direct";

export function aiRoute(provider: string, needsKey: boolean, mode: AiMode): AiRoute {
  if (mode !== "phone") return "direct";
  if (provider === "ollama") return "local";
  return needsKey ? "relay" : "direct";
}

/** The address the SDK builds its paths on (`<baseURL>/chat/completions`, `/messages`, …): the desktop relay, the
 *  phone's own Ollama proxy, or the provider's saved/default address. */
export function aiBaseURL(o: { route: AiRoute; baseURL: string; fallback: string; origin: string; ollama: string }): string {
  const base = o.route === "local" ? o.ollama : o.route === "relay" ? `${o.origin}/ai` : o.baseURL || o.fallback;
  return base.replace(/\/+$/, "");
}
