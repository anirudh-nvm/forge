/** Turns what they said into today's plan, on the phone and without AI. */
import { displayTitle } from "../types/commitment";
import { formatTime, parseTimeToMinutes } from "../utils/timeUtils";
import { isWholeDay } from "./pipeline/EventDefaults";
import { activityIn, sameName } from "./pipeline/Naming";
import { isAbout } from "./PriorityKeywords";
import { readPlan } from "./ReadPlan";
import { scheduleDay } from "./Scheduler";
import type { BrainInput, BrainOutput, CalendarEvent, FixedEvent, FlexibleTask, Slot } from "./types";

const clock = (date: Date) => formatTime(date.getHours() + date.getMinutes() / 60);
const spanOf = ({ startTime, endTime }: FixedEvent): Slot => {
  const [start, end] = [parseTimeToMinutes(startTime), parseTimeToMinutes(endTime)];
  return { start, end: end < start ? end + 24 * 60 : end };
};

/** Their calendar and what they said, with nothing planned twice: "gym", and Gym at 6 on the calendar, is gym at 6. */
function withCalendar(events: CalendarEvent[], fixed: FixedEvent[], tasks: FlexibleTask[]): { fixed: FixedEvent[]; tasks: FlexibleTask[] } {
  const theirs = [...fixed];
  const open = [...tasks];
  const others: FixedEvent[] = [];
  for (const { title: label, start, end } of events) {
    const event: FixedEvent = { title: activityIn(label)?.entity ?? label, label, startTime: clock(start), endTime: clock(end), onCalendar: true };
    const at = spanOf(event);
    const isIt = (t: FixedEvent | FlexibleTask) => sameName(displayTitle(t), label);
    const said = fixed.some((f) => {
      const { start: from, end: to } = spanOf(f);
      // A lecture during college is part of college.
      return (isIt(f) && from < at.end && at.start < to) || (f.title === event.title && isWholeDay(f.title, displayTitle(f)) && from <= at.start && at.end <= to);
    });
    if (said) continue;
    const i = open.findIndex((t) => isIt(t) && t.constraints.length === 0 && (t.sessionCount ?? 1) === 1 && (t.estimatedMinutes ?? 0) <= at.end - at.start);
    if (i < 0) others.push(event);
    else theirs.push({ ...event, title: open[i].title, label: open.splice(i, 1)[0].label, onCalendar: false });
  }
  return { fixed: [...others, ...theirs], tasks: open };
}

export function generatePlan(input: BrainInput): BrainOutput {
  const { conversation, priorities, currentTime: now, calendarEvents = [], agreed, preferredWindows = {}, afterSleep } = input;
  const { fixed: said, tasks: asked, left, ...edges } = readPlan(conversation, { now, agreed, afterSleep });
  // Nothing in their words to plan, like "i'm exhausted".
  if (said.length === 0 && asked.length === 0) return { todayPlan: { commitments: [], timeline: [], unscheduled: left, status: "draft" } };

  const { fixed, tasks } = withCalendar(calendarEvents, said, asked);
  const wanted = tasks.map((task): FlexibleTask => {
    const window = preferredWindows[task.title.toLowerCase()];
    const theirs = task.after !== undefined || task.before !== undefined || task.constraints.length > 0;
    return { ...task, priority: isAbout(task, priorities), prefers: window && !theirs ? [...(task.prefers ?? []), { type: window }] : task.prefers };
  });

  const day = scheduleDay(fixed, wanted, { now, ...edges });
  const missed = afterSleep ? day.unscheduled.map((u) => ({ ...u, reason: u.reason.replace(/has already passed today$/, "is before you wake up") })) : day.unscheduled;
  return { todayPlan: { ...day, unscheduled: [...missed, ...left] } };
}
