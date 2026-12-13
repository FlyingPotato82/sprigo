// A talk's developer log (#232, step 4): src/devlog.ts's JSONL file plus the two live sources that feed it, turn
// latency and the model's prompt trace, closed together. The tutor call and the chat each open one; nothing here
// throws or awaits, so a learner never notices it. The pure shaping lives in src/devlog.ts so node --test can load it.
import { devModeOn, log, promptData, talkLog, type TalkLog, type TalkMeta } from "./devlog";
import { onSummary, steps } from "./latency";
import { onTrace } from "./ai";
import type { AiFeature } from "./usage";

/** Which prompts belong to a talk: a chat's translation and a rehearsal's debrief are part of it too.
 *  Everything else (a lesson, a score) is its own feature and goes to the app log. */
const TALK_FEATURES = new Set<AiFeature>(["tutor"]);

/** A talk's log before it opens (the screen has not mounted yet): writes nothing. */
export const noTalk: TalkLog = { event() {}, close() {} };

/** Opens the log of one call or chat and hangs latency and the prompt trace off it. `close` is safe to call twice and
 *  stops both subscriptions; with developer mode off this is the no-op log and nothing is subscribed. */
export function openTalk(talkId: string, meta: TalkMeta): TalkLog {
  const talk = talkLog(talkId, meta);
  if (!devModeOn()) return talk;
  let systemHash: string | undefined; // the system prompt this talk last wrote in full
  // Each disposer clears its slot only while this talk still owns it, so an old close cannot mute a newer talk.
  const stopMarks = onSummary((m) => talk.event("latency", Object.fromEntries(steps(m))));
  const stopTrace = onTrace((t) => {
    if (TALK_FEATURES.has(t.feature)) {
      const shaped = promptData(t, systemHash);
      systemHash = shaped.systemHash;
      talk.event("prompt", shaped.data);
    } else {
      log.info("ai", `${t.feature} call`, promptData(t).data); // the app log, not this talk's file
    }
  });
  return {
    event: (type, data) => talk.event(type, data),
    close() {
      stopMarks();
      stopTrace();
      talk.close();
    },
  };
}
