import type { AIClient } from "../AIClient";
import type { MediaPart } from "../types/AIResponse";
import { buildMentorConversationPrompt, type MentorConversationContext } from "../prompts/MentorConversationPrompt";
import { jsonWithRetry } from "../RetryEngine";
import { classifyError, type GracefulFailure } from "../GracefulFailure";
import { Logger } from "../debug/Logger";
import type { DayChange } from "../../day/PlaceChanges";
import { keepKnownTimes, plannedSources, readChanges, withQuestion } from "../../mentor/MentorChanges";
import { considerMemory, describeMemory, meansTheLastThing, resolveForget, soundsLikeDanger, soundsUnwell, stem, type MemoryOffer, type ToldMemory } from "../../mentor/ToldMemory";

export type MentorTurn = {
  /** What was said out loud, word for word. */
  heard: string;
  /** What the photo or video showed. */
  seen: string;
  reply: string;
  /** Today in plain words, for the user to confirm before the planner gets it. */
  day: string;
  /** What to change on a day that is already planned, checked against their words. */
  changes: DayChange[];
  /** Something they said that is worth keeping, already checked against their words. */
  remember: MemoryOffer | null;
  /** What they asked to forget. Only their yes deletes it. */
  forget: ToldMemory | null;
};

export type MentorTurnResult = { ok: true; turn: MentorTurn } | { ok: false; failure: GracefulFailure };

export type MentorTurnInput = Omit<MentorConversationContext, "attached"> & { media: MediaPart[] };

const HISTORY_LINES = 12;

export function kindOf(mimeType: string): "audio" | "image" | "video" {
  if (mimeType.startsWith("audio/")) return "audio";
  return mimeType.startsWith("video/") ? "video" : "image";
}

/** Counts a mentor could quote as fact: "2 of 7", "3 out of your last 5", "40%", "4 times". */
const CLAIM = /\b\d+\s+(?:out\s+)?of\s+(?:\w+\s+){0,3}?\d+\b|\b\d+\s?%|\b(?:\d+\s+times|times\s+\d+)\b/gi;
/** Placing something in the past: true only if a source says the same. */
const PAST_TIME = /\b(?:yesterday|last (?:night|week|month|time|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|past (?:week|month|few \w+)|(?:few|couple of) (?:days|weeks) ago|both times|every time|lately|recently)\b/gi;
/** Telling the user what they did or said. */
const PAST_ACT = /\byou(?:'ve| have| had)?(?: \w+ly| also| already| just)? (?:kept|keep|missed|skipped|tried|said|told|mentioned|promised|finished|completed|dropped|did|didn't|haven't|planned|failed|gave|managed)\b/i;

/** Repeating what they said: up to the end of that thought, every word needs to be theirs. */
const THEIR_WORDS = /\byou(?:'ve| have)?(?: also| already| just| once)? (?:said|told me|mentioned|promised)\b(.*?)(?:[,;:.!?]|$)/;
/** Words that can join someone's facts without changing them. */
const JOINING = new Set("you'd you're you'll you've it's that's hit go going doing get getting start starting put make head matter matters important because reason care want wants wanted need needs about thing things something would could will can like".split(" "));

/** Being thankful they spoke up is not a claim about their past. */
const THANKS = /\b(?:glad|grateful|thank you|thanks|means a lot)(?: that| for)? you(?:'ve)? (?:told|said|shared|telling|saying)\b/g;
/** Only the app knows whether something was saved or forgotten. */
const SAVED_CLAIM = /\bi(?:'ve| have|'ll| will)(?: \w+){0,3} (?:remember|saved|stored|forgotten|deleted|erased)\b/;

const NUMBER_WORDS: Record<string, string> = {
  once: "1 times", twice: "2 times", one: "1", two: "2", three: "3", four: "4", five: "5",
  six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
};
const NOT_A_TOPIC = new Set(
  ("the and for you your that this too with was were are not have had has but all out why what when how want try time times " +
    "yesterday last night week weeks month both every lately recently said told kept keep missed skipped tried mentioned promised " +
    "finished completed dropped did planned failed gave managed again same really just did today tonight morning afternoon evening " +
    "four from they them their because been what's it's you've didn't haven't").split(" ")
);

const plain = (s: string) =>
  s.toLowerCase().replace(/’/g, "'").replace(/\b(once|twice|one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => NUMBER_WORDS[w]);
const topics = (s: string) => (s.match(/[a-z][a-z']{2,}/g) ?? []).filter((w) => !NOT_A_TOPIC.has(w));

/**
 * Drop any sentence about the user's past that isn't backed by the evidence or
 * by their own words: a count, a time, or "you skipped...", each needs a source
 * about the same thing. A mentor who makes up your history is worse than a
 * quiet one, and a prompt alone does not stop it.
 */
export function keepSupportedClaims(reply: string, sources: string[]): string {
  const known = sources.map(plain).map((source) => ({
    source,
    numbers: new Set(source.match(/\d+/g) ?? []),
    topics: new Set(topics(source)),
    stems: new Set(topics(source).map(stem)),
  }));
  return reply
    .split(/(?<=[.!?])\s+/)
    .filter((original) => {
      const sentence = plain(original).replace(THANKS, "");
      if (SAVED_CLAIM.test(sentence)) return false;
      const counts = sentence.match(CLAIM) ?? [];
      const times = sentence.match(PAST_TIME) ?? [];
      const theirs = topics(THEIR_WORDS.exec(sentence)?.[1] ?? "").filter((w) => !JOINING.has(w)).map(stem);
      if (theirs.length > 0 && !known.some((k) => theirs.every((w) => k.stems.has(w)))) return false;
      if (counts.length === 0 && times.length === 0 && !PAST_ACT.test(sentence)) return true;
      const about = topics(sentence);
      return known.some(
        (k) =>
          about.some((t) => k.topics.has(t)) &&
          times.every((t) => k.source.includes(t)) &&
          counts.every((c) => (c.match(/\d+/g) ?? []).every((n) => k.numbers.has(n)))
      );
    })
    .join(" ")
    .trim();
}

/** There is no card to look at when nothing changes. */
const POINTS_AT_CARD = /\b(?:have|take) (?:a|another) look\b|\blook at this\b/i;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseMentorTurn(raw: unknown, input: MentorTurnInput): MentorTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kinds = input.media.map((m) => kindOf(m.mimeType));
  // The model sometimes "sees" things in a voice note. Only believe a sense it had.
  const heard = kinds.some((k) => k !== "image") ? text(o.heard) : "";
  const seen = kinds.some((k) => k !== "audio") ? text(o.seen) : "";
  const day = text(o.day);
  const told = input.memories.map((m) => `${describeMemory(m)}. ${m.quote}`);
  const said = input.history.filter((m) => m.role === "user").map((m) => m.text);
  // Someone in danger gets every word of care; there is no history to argue about.
  const theirs = [input.text, heard, ...said].join("\n");
  const inDanger = soundsLikeDanger(theirs);
  const unwell = soundsUnwell(theirs);
  const { planned } = input;
  // Their day waits only while they are saying it, not for the rest of the chat.
  const inDangerNow = soundsLikeDanger([input.text, heard].join("\n"));
  const { changes, ask } = planned && !inDangerNow ? readChanges(o.changes, planned, [input.text, heard, seen, ...said].join("\n")) : { changes: [], ask: "" };
  const sources = [...(unwell ? [] : input.evidence), ...told, ...said, input.text, heard, seen, day];
  let reply = inDanger ? text(o.reply) : keepSupportedClaims(text(o.reply), planned ? [...sources, ...plannedSources(planned)] : sources);
  if (planned && inDangerNow) reply = reply.split(/(?<=[.!?])\s+/).filter((s) => !POINTS_AT_CARD.test(s)).join(" ") || "i'm here, and i'm glad you told me.";
  else if (planned) reply = keepKnownTimes(reply, planned, changes, sources.join("\n"));
  if (!text(o.reply) && !day && !heard && changes.length === 0) return null;
  if (changes.length > 0 && !reply) reply = "have a look at this.";
  reply = withQuestion(reply, ask || null);
  const forget = resolveForget(o.forget, input.memories);
  const remember = forget
    ? null
    : considerMemory(o.remember, {
        saved: input.memories,
        typed: input.text,
        heard,
        saidBefore: said,
        direction: input.direction,
        declined: input.declined,
        today: input.today,
        newId: `told_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      });
  return { heard, seen, day, changes, remember, forget, reply: reply || (day ? "here's what i have for today." : remember || forget || meansTheLastThing(input.text) ? "okay." : "i hear you. tell me more.") };
}

export function createMentorConversationService(client: AIClient) {
  async function respond(input: MentorTurnInput): Promise<MentorTurnResult> {
    const { media, ...ctx } = input;
    const { system, user } = buildMentorConversationPrompt({
      ...ctx,
      history: ctx.history.slice(-HISTORY_LINES),
      attached: media.map((m) => kindOf(m.mimeType)),
    });
    try {
      const result = await jsonWithRetry<unknown>(
        client,
        {
          messages: [
            { role: "system", content: system },
            { role: "user", content: user, media },
          ],
          temperature: 0.5,
          maxTokens: 2048,
          operation: "mentor",
          fast: true,
        },
        { maxAttempts: 2 }
      );
      const turn = parseMentorTurn(result.data, input);
      if (turn) return { ok: true, turn };
      return { ok: false, failure: classifyError(new Error("empty mentor turn")) };
    } catch (e) {
      const failure = classifyError(e);
      Logger.warn(`[mentor] turn failed (${failure.kind})`);
      return { ok: false, failure };
    }
  }
  return { respond };
}

export type MentorConversationService = ReturnType<typeof createMentorConversationService>;
