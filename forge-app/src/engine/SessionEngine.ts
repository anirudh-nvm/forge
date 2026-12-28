import type { Session, SessionStatus } from "../types/todayPlan";
import { dayMinutesNow, parseTimeToMinutes } from "../utils/timeUtils";

export function getSessionState(session: Session, currentTime: Date): SessionStatus {
  if (session.status === "completed") return "completed";
  if (session.status === "missed") return "missed";

  const minutes = dayMinutesNow(currentTime);
  if (minutes >= parseTimeToMinutes(session.scheduledEnd)) return "missed";
  return minutes >= parseTimeToMinutes(session.scheduledStart) ? "active" : "waiting";
}

/** A clock that ticks: "59:42", or "1:12:05" with an hour or more to go. */
export function timeLeft(endTime: string, now: Date): string {
  const left = Math.max(0, (parseTimeToMinutes(endTime) - dayMinutesNow(now)) * 60 - now.getSeconds());
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = String(left % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
