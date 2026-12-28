/** What is left of today, in the line above the chat. */
import { nameOf } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { parseTimeToMinutes } from "../utils/timeUtils";

const SHOWN = 4;

const short = (time: string) => time.replace(/ [AP]M$/, "");

export function dayAhead(plan: TodayPlan, now: number, activeId?: string): string {
  const open = plan.commitments
    .filter((c) => !c.completed)
    .map((c) => {
      const start = parseTimeToMinutes(c.startTime);
      const end = parseTimeToMinutes(c.endTime);
      return { c, start, end: end < start ? end + 24 * 60 : end };
    })
    .sort((a, b) => a.start - b.start);
  const current = open.find((s) => s.c.id === activeId) ?? open.find((s) => s.start <= now && now < s.end);
  const ahead = open.filter((s) => s !== current && s.start > now);

  const listed = ahead.slice(0, SHOWN).map(({ c }) => `${nameOf(c)} ${short(c.startTime)}`);
  if (ahead.length > SHOWN) listed.push(`+ ${ahead.length - SHOWN} more`);
  if (current) listed.unshift(now < current.end ? `${nameOf(current.c)} until ${short(current.c.endTime)}` : `still in ${nameOf(current.c)}`);
  return listed.join(" · ") || "nothing else planned today";
}
