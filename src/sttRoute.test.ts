import { test } from "node:test";
import assert from "node:assert/strict";
import { companionTranscribeUrl, transcribeRoute } from "./sttRoute.ts";

test("the phone always transcribes on the desktop, whichever provider is selected", () => {
  assert.equal(transcribeRoute("deepgram", "phone"), "desktop");
  assert.equal(transcribeRoute("whisper", "phone"), "desktop");
  // A custom endpoint (#220) is forwarded to the desktop too. Until #220 reaches the desktop, /transcribe answers
  // 501 Unsupported provider; it is never silently transcribed as whisper.
  assert.equal(transcribeRoute("custom", "phone"), "desktop");
});

test("the desktop keeps its own provider", () => {
  assert.equal(transcribeRoute("deepgram", "desktop"), "deepgram");
  assert.equal(transcribeRoute("whisper", "desktop"), "whisper");
  assert.equal(transcribeRoute("custom", "desktop"), "custom");
  assert.equal(transcribeRoute("custom", "web"), "custom");
  assert.equal(transcribeRoute("custom", "browser"), "custom");
});

test("the web build is unchanged: Deepgram in the browser, whisper on its server", () => {
  assert.equal(transcribeRoute("deepgram", "web"), "deepgram");
  assert.equal(transcribeRoute("whisper", "web"), "desktop");
});

test("the browser preview keeps the dev key path", () => {
  assert.equal(transcribeRoute("deepgram", "browser"), "deepgram");
  assert.equal(transcribeRoute("whisper", "browser"), "whisper");
});

test("the companion request names the provider and the language", () => {
  assert.equal(companionTranscribeUrl("deepgram", "pt-BR"), "/transcribe?provider=deepgram&lang=pt-BR");
  assert.equal(companionTranscribeUrl("whisper", "en"), "/transcribe?provider=whisper&lang=en");
});
