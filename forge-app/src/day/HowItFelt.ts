/** How a day feels: what they say in the morning and after each promise, so the next one starts from there. */
import { StorageEngine } from "../storage/StorageEngine";
import type { EnergyLevel, TaskCheckInResponse } from "../types/companion";
import { addDays, forgeDate } from "./ForgeDay";

export type DayFeeling = { date: string; energy?: EnergyLevel; checkIns: TaskCheckInResponse[] };

/** The answers to "how was it?" once a promise is kept. */
export const FEELINGS_AFTER: { response: TaskCheckInResponse; label: string }[] = [
  { response: "tiring", label: "tiring" },
  { response: "productive", label: "productive" },
  { response: "need_break", label: "need a break" },
  { response: "fine", label: "fine" },
  { response: "great", label: "great" },
];

const WENT_WELL: TaskCheckInResponse[] = ["productive", "fine", "great"];

/** Only today and the day before are ever used, so nothing older is kept. */
async function note(change: (today: DayFeeling) => DayFeeling): Promise<void> {
  const date = forgeDate();
  const kept = await StorageEngine.loadFeelings();
  const today = kept.find((f) => f.date === date) ?? { date, checkIns: [] };
  await StorageEngine.saveFeelings([...kept.filter((f) => f.date === addDays(date, -1)), change(today)]);
}

export const noteEnergy = (energy: EnergyLevel) => note((today) => ({ ...today, energy }));

export const noteCheckIn = (response: TaskCheckInResponse) =>
  note((today) => ({ ...today, checkIns: [...today.checkIns, response] }));

/** What Forge asks first, and what it says about yesterday once they've answered. */
export async function firstQuestion(): Promise<{ question: string; yesterday: string | null }> {
  const date = addDays(forgeDate(), -1);
  const last = (await StorageEngine.loadFeelings()).find((f) => f.date === date);
  switch (last?.energy) {
    case "tired":
      return last.checkIns.some((c) => WENT_WELL.includes(c))
        ? { question: "ready for another one?", yesterday: null }
        : { question: "feeling any better today?", yesterday: "yesterday felt pretty heavy." };
    case "good":
    case "energized":
      return { question: "feeling about the same today?", yesterday: null };
    default:
      return { question: "how are you feeling today?", yesterday: null };
  }
}

export const ENERGY_REPLY: Record<EnergyLevel, string> = {
  tired: "thanks for telling me.",
  neutral: "nice.",
  good: "good.",
  energized: "love to hear that.",
};
