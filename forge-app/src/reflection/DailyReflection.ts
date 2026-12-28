/** The look back at the end of a day: what was kept, a few words about it, and what they say themselves. */
import type { AIClient } from "../ai/AIClient";
import { promisesOn } from "../day/Promises";
import { OFFLINE_CARE } from "../mentor/NoAnswer";
import { soundsLikeDanger } from "../mentor/ToldMemory";
import { StorageEngine } from "../storage/StorageEngine";
import { isKept, nameOf, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";

type Named = { id: string; name: string };

export type LookBack = {
  date: string;
  kept: Named[];
  notKept: Named[];
  /** Promises they haven't said anything about yet. */
  open: Named[];
  /** How it went, in a line. */
  headline: string;
  /** A sentence to go with it, from what is on the phone. */
  summary: string;
};

/** What stays of a day's reflection. */
export type DailyReflection = {
  date: string;
  summary: string;
  userResponse: string;
  aiFollowUp?: string;
};

const promises = (n: number) => `promise${n === 1 ? "" : "s"}`;

const together = (names: string[]) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

function inWords(kept: Named[], notKept: Named[], open: Named[]): Pick<LookBack, "headline" | "summary"> {
  const answered = kept.length + notKept.length;
  const count = `${kept.length} of ${answered} ${promises(answered)} kept`;
  if (open.length > 0) {
    return { headline: answered > 0 ? `${count} so far.` : "how did today go?", summary: `i don't know yet how ${together(open.map((p) => p.name))} went.` };
  }
  if (answered === 0) return { headline: "nothing to weigh tonight.", summary: "nothing of your own was promised today." };
  // A zero in big letters helps nobody.
  if (kept.length === 0) return { headline: "today didn't go to plan.", summary: "that happens. pick one thing to protect tomorrow." };
  return { headline: `${count} today.`, summary: notKept.length === 0 ? "that's what trusting yourself looks like." : `carry ${notKept[0].name} into tomorrow.` };
}

/** Only what they promised themselves counts: college and meetings aren't theirs to keep or break. */
export function lookBack(plan: TodayPlan, date: string): LookBack {
  const all = promisesOn(plan);
  const named = (which: (c: Commitment) => boolean): Named[] => all.filter(which).map((c) => ({ id: c.id, name: nameOf(c) }));
  const kept = named((c) => isKept(c));
  const notKept = named((c) => c.completed && !isKept(c));
  const open = named((c) => !c.completed);
  return {
    date,
    kept,
    notKept,
    open,
    ...inWords(kept, notKept, open),
  };
}

type Mentor = Pick<AIClient, "chat" | "isConfigured">;

/** Null whenever the mentor can't answer: the look back works without it. */
async function ask(mentor: Mentor, system: string, lines: string[], maxTokens: number): Promise<string | null> {
  if (!mentor.isConfigured()) return null;
  try {
    const { content } = await mentor.chat({
      messages: [{ role: "system", content: system }, { role: "user", content: lines.join("\n") }],
      temperature: 0.7,
      maxTokens,
      operation: "reflection",
      fast: true,
    });
    return content.trim() || null;
  } catch {
    return null;
  }
}

const names = (list: Named[]) => list.map((p) => p.name).join(", ");

/** The mentor's own words about the day. */
export function mentorSummary(day: LookBack, mentor: Mentor): Promise<string | null> {
  const total = day.kept.length + day.notKept.length + day.open.length;
  if (total === 0) return Promise.resolve(null);
  return ask(
    mentor,
    "You are Forge, a calm and thoughtful scheduling mentor. Write a daily reflection.",
    [
      `Today is ${day.date}.`,
      `They made ${total} ${promises(total)} to themselves.`,
      ...(day.kept.length > 0 ? [`Kept: ${names(day.kept)}.`] : []),
      ...(day.notKept.length > 0 ? [`Not kept: ${names(day.notKept)}.`] : []),
      ...(day.open.length > 0 ? [`They haven't said yet how these went: ${names(day.open)}. Don't guess.`] : []),
      "",
      "Write a warm, 2-3 sentence reflection on how the day went.",
      "Be observational, not judgmental. Acknowledge what got done.",
      "If something wasn't kept, note it gently without guilt.",
      "End with one thing to carry into tomorrow.",
      "Do not use markdown. Write like you're talking to a friend.",
    ],
    200
  );
}

function answerTo(words: string, day: LookBack, mentor: Mentor): Promise<string | null> {
  return ask(
    mentor,
    "You are Forge, a calm and thoughtful scheduling mentor. Respond to the user's reflection in one sentence.",
    [
      "The user just reflected on their day.",
      `Their day: ${day.kept.length} of ${day.kept.length + day.notKept.length} ${promises(2)} kept.`,
      `They said: "${words}"`,
      "",
      "Respond with ONE warm sentence. 10-20 words max.",
      "Acknowledge what they said. Be encouraging or validating.",
      "Do not repeat their words back. Do not use markdown.",
      "Write like a thoughtful friend, not a therapist.",
    ],
    60
  );
}

/**
 * Keeps what they said, and returns what Forge says back, or null. It is saved
 * first, so nothing after that can lose it. Someone in danger is told who to
 * call, and those words never leave the phone.
 */
export async function keepWords(words: string, day: LookBack, summary: string, mentor: Mentor): Promise<string | null> {
  const said: DailyReflection = { date: day.date, summary, userResponse: words };
  await StorageEngine.saveReflection(said).catch(() => {});
  const aiFollowUp = soundsLikeDanger(words) ? OFFLINE_CARE : await answerTo(words, day, mentor);
  if (aiFollowUp) await StorageEngine.saveReflection({ ...said, aiFollowUp }).catch(() => {});
  return aiFollowUp;
}
