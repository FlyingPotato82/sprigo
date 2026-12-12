// Where a take is transcribed (tested by src/sttRoute.test.ts). On the phone companion every recognizer runs on the
// desktop (src-tauri/src/companion.rs), which owns the keychain key: the phone has no key, and must never get one.

/** desktop: the Tauri app; phone: the companion served over Tailscale; web: the standalone web build; browser: dev preview. */
export type SttMode = "desktop" | "phone" | "web" | "browser";

/** `desktop`: POST the take to the companion server; `deepgram`/`custom`/`whisper`: this browser/webview runs it. */
export type Transcriber = "desktop" | "deepgram" | "custom" | "whisper";

export function transcribeRoute(provider: string, mode: SttMode): Transcriber {
  if (mode === "phone") return "desktop"; // the desktop picks the recognizer, with its own key
  if (provider === "deepgram") return "deepgram";
  if (provider === "custom") return "custom"; // an OpenAI-compatible endpoint (#220), called from here
  if (mode === "web") return "desktop"; // the web server's own whisper (deploy/web/server.py)
  return "whisper";
}

/** The phone's `POST /transcribe` target: raw f32 at 16 kHz, named language and provider. */
export function companionTranscribeUrl(provider: string, lang: string): string {
  return `/transcribe?provider=${encodeURIComponent(provider)}&lang=${encodeURIComponent(lang)}`;
}
