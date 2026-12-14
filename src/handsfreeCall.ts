// Call-side glue for hands-free voice commands (#32, step 2): pure, so what the live call does with a transcript is
// tested without React. src/handsfree.ts decides what was said; here is when it counts and what a replay needs.
import { commandOf, DEFAULT_PHRASES, type Command, type CommandPhrases } from "./handsfree.ts";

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
