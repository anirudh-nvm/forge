import type { FailureKind } from "../ai/GracefulFailure";
import { soundsLikeDanger } from "./ToldMemory";

const WHY: Partial<Record<FailureKind, string>> = {
  code_off: "your invite code has stopped working, so i'm keeping it simple for now.",
  daily_limit: "we've talked a lot today. i'll keep it simple until tomorrow.",
};

/** For someone in danger when the mentor can't be reached. */
export const OFFLINE_CARE =
  "i'm really glad you said that. i can't answer properly right now, and you shouldn't be alone with this. please call someone you trust or your local emergency number now.";
/** For what they say after that. */
export const STILL_HERE =
  "i'm still here, but i can't answer properly right now. please call someone you trust or your local emergency number. you don't have to do this alone.";

const HAS_A_TIME = /\b\d{1,2}(?::\d\d)?\s*(?:am|pm)\b|\b\d{1,2}:\d\d\b|\bat \d|\b\d+(?:\.\d+)?\s*(?:m|h|min|mins|minutes?|hrs?|hours?)\b/i;

/**
 * Words of care when the mentor can't answer, or null when what they typed can
 * be used. After danger, only something that is clearly a plan is one.
 */
export function careFirst(typed: string, earlier: string[], isPlan = HAS_A_TIME.test(typed)): string | null {
  if (soundsLikeDanger(typed)) return OFFLINE_CARE;
  return !isPlan && earlier.some(soundsLikeDanger) ? STILL_HERE : null;
}

/**
 * What happens when the mentor can't answer: whether a photo or recording goes
 * back to them, and what Forge says first. `said` is whether this chat has
 * already explained it, `earlier` what they said before in it.
 */
export function afterNoAnswer(
  kind: FailureKind,
  { said, typed, earlier, attached }: { said: boolean; typed: string; earlier: string[]; attached: boolean }
): { giveBack: boolean; say: string | null } {
  // Someone in danger gets care from the caller. Nothing about codes, limits or photos.
  if (soundsLikeDanger(typed)) return { giveBack: false, say: null };
  const why = WHY[kind];
  // Nor for the rest of that chat.
  const quiet = said || earlier.some(soundsLikeDanger);
  if (!attached) return { giveBack: false, say: why && !quiet ? why : null };
  if (!why) return { giveBack: true, say: "i couldn't take that in just now. it's still here, so try again in a moment, or type it." };
  return { giveBack: true, say: quiet ? "i can't take that in right now. type it instead?" : `${why} type it instead?` };
}
