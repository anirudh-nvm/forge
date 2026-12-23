import type { Session, SessionStatus } from "../types/todayPlan";
import { parseTimeToMinutes as parseTime, dayMinutesNow } from "../utils/timeUtils";

function getCurrentMinutes(now: Date): number {
  return dayMinutesNow(now);
}

export function getSessionState(session: Session, currentTime: Date): SessionStatus {
  if (session.status === "completed") return "completed";
  if (session.status === "missed") return "missed";

  const currentMinutes = getCurrentMinutes(currentTime);
  const startMinutes = parseTime(session.scheduledStart);
  const endMinutes = parseTime(session.scheduledEnd);

  if (currentMinutes >= endMinutes) {
    return "missed";
  }

  if (currentMinutes >= startMinutes) {
    return "active";
  }

  return "waiting";
}

export function getTimeUntilSession(session: Session, currentTime: Date): number {
  const currentMinutes = getCurrentMinutes(currentTime);
  const startMinutes = parseTime(session.scheduledStart);

  return Math.max(0, startMinutes - currentMinutes);
}

export function getTimeRemainingInSession(session: Session, currentTime: Date): number {
  const currentMinutes = getCurrentMinutes(currentTime);
  const endMinutes = parseTime(session.scheduledEnd);

  return Math.max(0, endMinutes - currentMinutes);
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hrs === 0) return `${mins} minutes`;
  if (mins === 0) return `${hrs} hours`;
  return `${hrs} hours ${mins} minutes`;
}

/** A clock that ticks: "59:42", or "1:12:05" with an hour or more to go. */
export function timeLeft(endTime: string, now: Date): string {
  const left = Math.max(0, (parseTime(endTime) - getCurrentMinutes(now)) * 60 - now.getSeconds());
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = String(left % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function formatCountdown(minutes: number): string {
  if (minutes <= 0) return "now";

  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}
