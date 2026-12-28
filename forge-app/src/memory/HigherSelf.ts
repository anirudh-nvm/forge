/** The voice of their higher self: something true about how they've been doing, at most once a week. */
import { addDays, forgeDate } from "../day/ForgeDay";
import { StorageEngine } from "../storage/StorageEngine";
import type { TrustEvent, TrustScore } from "../types/todayPlan";

const QUIET_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (event: TrustEvent, now: Date) => (now.getTime() - new Date(event.timestamp).getTime()) / DAY_MS;
const averageChange = (events: TrustEvent[]) => events.reduce((sum, e) => sum + e.trustChange, 0) / events.length;
const kept = (e: TrustEvent) => e.outcome === "completed" || e.outcome === "mostlyCompleted";

export function whatItSees({ current, history }: TrustScore, now: Date): string | null {
  if (history.length >= 20 && averageChange(history.slice(-10)) > averageChange(history.slice(-20, -10)) + 1) {
    return "i've been watching quietly. you're keeping more of your promises than you were a little while ago. don't lose that.";
  }

  const lastFew = history.slice(-5);
  if (history.length >= 15 && daysAgo(lastFew[0], now) <= QUIET_DAYS && lastFew.filter((e) => e.outcome === "skipped").length >= 3) {
    return "the last few days have been hard. that's okay. one small promise today changes the direction.";
  }

  const lastTen = history.slice(-10);
  const keptOfTen = lastTen.filter(kept).length;
  if (lastTen.length === 10 && keptOfTen >= 8) {
    return `you kept ${keptOfTen} of your last 10 promises. that's someone you can trust.`;
  }

  const months = history.length > 0 ? Math.floor(daysAgo(history[0], now) / 30) : 0;
  if (months >= 1 && current >= 60) {
    return `it's been ${months} month${months === 1 ? "" : "s"} since you started. look how far you've come.`;
  }
  return null;
}

/** What it would say now. On the day it spoke, that is still what it says. */
export async function loadHigherSelf(): Promise<string | null> {
  const [spoke, score] = await Promise.all([StorageEngine.loadHigherSelfSpoke(), StorageEngine.loadTrustScore()]);
  const today = forgeDate();
  if (spoke?.on === today) return spoke.text;
  if (spoke && addDays(spoke.on, QUIET_DAYS) > today) return null;
  return score ? whatItSees(score, new Date()) : null;
}

/** They saw it, so it stays quiet for a week. */
export async function higherSelfSpoke(text: string): Promise<void> {
  await StorageEngine.saveHigherSelfSpoke({ on: forgeDate(), text });
}
