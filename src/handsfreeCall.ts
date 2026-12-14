// Call-side glue for hands-free voice commands (#32, step 2): pure, so what the live call does with a transcript is
// tested without React. src/handsfree.ts decides what was said; here is when it counts and where it goes.
import { commandOf, DEFAULT_PHRASES, type Command, type CommandPhrases } from "./handsfree.ts";

/** The call's state at the moment the transcript arrives. `echo`: the utterance's VAD start happened under the
 *  tutor's own voice (or within the post-playback window), so it may be the tutor heard through the speakers.
 *  `speaking`/`busy`: the tutor is still outputting this turn, so a replay must not race it. */
export type CommandState = { handsfree: boolean; echo?: boolean; speaking?: boolean; busy?: boolean; lastSay?: string };

/** What the call does with one transcript: `turn` is today's path; `drop` means a command with nothing safe to do
 *  right now (never a learner turn); the rest are the hands-free actions. */
export type CommandRoute =
  | { action: "turn" }
  | { action: "replay"; line: string; slow: boolean }
  | { action: "ask"; word: string }
  | { action: "end" }
  | { action: "drop" };

/** The command an utterance is, only while hands-free is on; otherwise it is a normal conversation turn. */
export function voiceCommand(text: string, handsfree: boolean, phrases: CommandPhrases = DEFAULT_PHRASES): Command | null {
  return handsfree ? commandOf(text, phrases) : null;
}

/** What repeat/slower replays: the last line spoken to the learner, and whether to slow it down. null for another
 *  command, and for a replay with nothing to replay yet (the call had not spoken). */
export function replayOf(cmd: Command, lastSay: string): { line: string; slow: boolean } | null {
  if (cmd.kind !== "repeat" && cmd.kind !== "slower") return null;
  const line = lastSay.trim();
  return line ? { line, slow: cmd.kind === "slower" } : null;
}

/** The route one learner transcript takes. An utterance heard while the tutor spoke (echo) is never a command: it
 *  follows today's path, so the tutor's own voice can't trigger one. */
export function routeCommand(text: string, state: CommandState, phrases: CommandPhrases = DEFAULT_PHRASES): CommandRoute {
  const command = voiceCommand(text, state.handsfree && !state.echo, phrases);
  if (!command) return { action: "turn" };
  if (command.kind === "stop") return { action: "end" };
  // A word to explain is a question with an answer, even while the tutor is busy: the call queues it, never drops it.
  if (command.kind === "what_means") return command.word ? { action: "ask", word: command.word } : { action: "drop" };
  const replay = replayOf(command, state.lastSay ?? "");
  return replay && !state.speaking && !state.busy ? { action: "replay", ...replay } : { action: "drop" };
}

/** The time a hands-free session has left, as m:ss for the call bar's unobtrusive hint (#32). Rounds up, so it reads
 *  10:00 when the session starts and 0:00 exactly when it ends. */
export function timeLeft(endsAt: number, now: number): string {
  const seconds = Math.ceil(Math.max(0, endsAt - now) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
