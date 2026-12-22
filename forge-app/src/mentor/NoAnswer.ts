import type { FailureKind } from "../ai/GracefulFailure";
import { soundsLikeDanger } from "./ToldMemory";

const WHY: Partial<Record<FailureKind, string>> = {
  code_off: "your invite code has stopped working, so i'm keeping it simple for now.",
  daily_limit: "we've talked a lot today. i'll keep it simple until tomorrow.",
};

/**
 * What happens when the mentor can't answer: whether a photo or recording goes
 * back to them, and what Forge says first. `said` is whether this chat has
 * already explained it.
 */
export function afterNoAnswer(
  kind: FailureKind,
  { said, typed, attached }: { said: boolean; typed: string; attached: boolean }
): { giveBack: boolean; say: string | null } {
  // Someone in danger gets care from the caller. Nothing about codes, limits or photos.
  if (soundsLikeDanger(typed)) return { giveBack: false, say: null };
  const why = WHY[kind];
  if (!attached) return { giveBack: false, say: why && !said ? why : null };
  if (!why) return { giveBack: true, say: "i couldn't take that in just now. it's still here, so try again in a moment, or type it." };
  return { giveBack: true, say: said ? "i can't take that in right now. type it instead?" : `${why} type it instead?` };
}
