import { useEffect, useState } from "react";
import { askForCalendar, calendarLine, canAskForCalendar, eventsFrom } from "../engine/CalendarEngine";

/**
 * Offers to plan around their calendar until they've answered, which the phone
 * only asks once. Null when there's nothing to offer. `startAt` is when the
 * day being planned begins, or null for right now.
 */
export function useCalendarOffer(startAt: Date | null, tell: (text: string) => void): (() => Promise<void>) | null {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    let left = false;
    canAskForCalendar().then((can) => !left && setOffered(can)).catch(() => {});
    return () => {
      left = true;
    };
  }, []);

  if (!offered) return null;
  return async () => {
    setOffered(false);
    if (!(await askForCalendar().catch(() => false))) return tell("okay, without it then.");
    const line = calendarLine(await eventsFrom(startAt ?? new Date()).catch(() => []));
    tell(line ? `okay. ${line}` : "okay. there's nothing on it for today.");
  };
}
