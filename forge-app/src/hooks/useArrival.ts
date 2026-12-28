import { useEffect, useEffectEvent, useState } from "react";
import type { ChatMessage } from "../components/conversation/MessageBubble";
import { useForge } from "../context/ForgeContext";
import { carryOverQuestion, type CarriedPromise } from "../day/CarryOver";
import { forgeDate, formatWake, isStillUp, wakeTimeOn } from "../day/ForgeDay";
import { ENERGY_REPLY, firstQuestion, noteEnergy } from "../day/HowItFelt";
import { calendarLine, eventsFrom } from "../engine/CalendarEngine";
import { DIRECTION_SUGGESTIONS, normalizeDirection } from "../identity/IdentityLink";
import { answerLearning, learningChoices, loadLearningPrompt } from "../learning/LearningFlow";
import { higherSelfSpoke, loadHigherSelf } from "../memory/HigherSelf";
import { beforePlanning } from "../observation/Noticing";
import { StorageEngine } from "../storage/StorageEngine";
import type { EnergyLevel } from "../types/companion";

/** After "not now", they aren't asked who they're becoming for a week. */
const DIRECTION_QUIET_MS = 7 * 24 * 60 * 60 * 1000;

const FEELINGS: Choice<EnergyLevel>[] = [["tired", "tired"], ["okay", "neutral"], ["good", "good"], ["energized", "energized"]];
const WAKE_TIMES = [6, 7, 8, 9, 10].map((hour): Choice<number> => [formatWake(hour * 60), hour * 60]);

type Choice<T> = [label: string, means: T];

export type Asking = {
  choices: { label: string; choose: () => void }[];
  /** Set when they can also answer in their own words. */
  answer?: (words: string) => void;
};

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** What's saved is a help here, never a reason for the conversation to stop. */
const orElse = <T>(load: Promise<T>, otherwise: T) => load.catch(() => otherwise);

/**
 * How a day's conversation begins: one question at a time, each only when
 * there is a reason to ask it, until they're ready to talk about their day.
 */
export function useArrival(say: (...messages: ChatMessage[]) => void) {
  const { lifeDirection, lifeSeason, setLifeDirection, startNextDayEarly } = useForge();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [ready, setReady] = useState(false);
  const [energy, setEnergy] = useState<EnergyLevel>();
  const [startAt, setStartAt] = useState<Date | null>(null);
  const [carried, setCarried] = useState<CarriedPromise[]>([]);
  const [noticed, setNoticed] = useState<string[]>([]);
  const [olderSelf, setOlderSelf] = useState<string | null>(null);

  const tell = (text: string) => say({ role: "forge", text });

  /** Asks, and waits for their answer. */
  const ask = <T>(question: string, choices: Choice<T>[], inTheirWords?: (words: string) => T): Promise<T> =>
    new Promise((answered) => {
      const settle = (words: string, means: T) => {
        setAsking(null);
        say({ role: "user", text: words });
        answered(means);
      };
      tell(question);
      setAsking({
        choices: choices.map(([label, means]) => ({ label, choose: () => settle(label, means) })),
        answer: inTheirWords && ((words) => settle(words, inTheirWords(words))),
      });
    });

  /** Late at night: when the day they're planning starts, or null for right now. */
  const askAboutSleep = async (): Promise<Date | null> => {
    const now = new Date();
    const wakes = await orElse(StorageEngine.loadWakeMinutes(), null);
    if (!isStillUp(now, wakes)) return null;
    const afterSleep = await ask(`it's ${formatWake(now.getHours() * 60 + now.getMinutes())}. planning for after you sleep?`, [
      ["after i sleep", true],
      ["i'm still going", false],
    ]);
    if (!afterSleep) {
      tell("okay, the rest of tonight then.");
      return null;
    }
    const minutes = wakes ?? (await ask("what time do you usually wake up?", WAKE_TIMES));
    if (wakes === null) StorageEngine.saveWakeMinutes(minutes).catch(() => {});
    await startNextDayEarly();
    tell(`okay. we'll start at ${formatWake(minutes)}.`);
    return wakeTimeOn(now, minutes);
  };

  const askAboutDirection = async (): Promise<void> => {
    if (lifeDirection) return;
    const skipped = await orElse(StorageEngine.loadDirectionSkippedAt(), null);
    if (skipped && Date.now() - Date.parse(skipped) < DIRECTION_QUIET_MS) return;
    const direction = await ask(
      "one question before we plan: who are you trying to become right now? one line is enough.",
      [...DIRECTION_SUGGESTIONS[lifeSeason].map((d): Choice<string> => [d, d]), ["not now", ""]],
      normalizeDirection
    );
    if (direction) {
      setLifeDirection(direction);
      tell(`got it. i'll connect your days to becoming ${direction}.`);
    } else {
      StorageEngine.saveDirectionSkippedAt(new Date().toISOString()).catch(() => {});
    }
  };

  const askAboutCarried = async (): Promise<boolean> => {
    const owed = await orElse(StorageEngine.loadCarryOver(), []);
    if (owed.length === 0) return false;
    const carry = await ask(carryOverQuestion(owed, forgeDate()), [["carry it over", true], ["let it go", false]]);
    // What they carry over stays saved until it's on a plan, in case they leave before then.
    if (carry) setCarried(owed);
    else StorageEngine.clearCarryOver().catch(() => {});
    tell(carry ? "okay, it's on today's list." : "okay, letting it go.");
    return carry;
  };

  const askAboutLearning = async (): Promise<void> => {
    const learned = await orElse(loadLearningPrompt(forgeDate()), null);
    if (!learned) return;
    const [yes, no] = learningChoices(learned);
    tell(answerLearning(learned, await ask(learned.question, [[yes, true], [no, false]])));
  };

  const lookBack = async (): Promise<void> => {
    const [days, memory, older] = await Promise.all([
      orElse(StorageEngine.loadDayArchives(), []),
      orElse(StorageEngine.loadObservationMemory(), {}),
      orElse(loadHigherSelf(), null),
    ]);
    setNoticed(beforePlanning(days, memory, forgeDate()));
    setOlderSelf(older);
    if (older) higherSelfSpoke(older).catch(() => {});
  };

  const begin = useEffectEvent(async () => {
    const first = await orElse(firstQuestion(), { question: "how are you feeling today?", yesterday: null });
    const feeling = await ask(first.question, FEELINGS);
    setEnergy(feeling);
    noteEnergy(feeling).catch(() => {});
    tell(ENERGY_REPLY[feeling]);
    await pause(1200);
    if (first.yesterday) {
      tell(first.yesterday);
      await pause(2000);
    }

    const start = await askAboutSleep();
    setStartAt(start);
    await askAboutDirection();
    const carrying = await askAboutCarried();
    await askAboutLearning();
    await lookBack();
    const known = calendarLine(await orElse(eventsFrom(start ?? new Date()), []));
    const invitation = carrying || known ? "walk me through the rest of today." : start ? "walk me through the day, from when you wake up." : "walk me through today.";
    tell(known ? `${known} ${invitation}` : invitation);
    setReady(true);
  });

  useEffect(() => {
    const timer = setTimeout(() => void begin(), 1200);
    return () => clearTimeout(timer);
  }, []);

  return {
    /** What it's waiting to hear, if anything. */
    asking,
    /** Nothing more to ask: they can talk about their day. */
    ready,
    /** Drops the questions, so they can just talk. */
    stopAsking: () => {
      setAsking(null);
      setReady(true);
    },
    energy,
    /** When the day they're planning begins; null for right now. */
    startAt,
    /** Promises from before that they want on this day. */
    carried,
    /** What Forge noticed over the past weeks, worth a word before they start. */
    noticed,
    /** What their older self has to say, at most once a week. */
    olderSelf,
  };
}
