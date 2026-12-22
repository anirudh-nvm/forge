import type { Commitment } from "../../src/types/commitment";
import type { TimelineItem } from "../../src/types/timeline";
import type { TodayPlan } from "../../src/types/todayPlan";

export type Row = [title: string, start: string, end: string, over?: Partial<Commitment>];
/** An active day with these commitments, in order. */
export function day(...rows: Row[]): TodayPlan {
  const commitments: Commitment[] = rows.map(([title, startTime, endTime, over]) => ({
    id: title.toLowerCase().replace(/\s+/g, "-"), title, startTime, endTime, completed: false, locked: false, priority: "medium", ...over,
  }));
  const timeline: TimelineItem[] = commitments.map((c) => ({
    id: c.id, kind: "commitment", title: c.title, startTime: c.startTime, endTime: c.endTime, locked: c.locked, completed: c.completed,
  }));
  return { greeting: "", summary: [], commitments, timeline, unscheduled: [], warnings: [], recommendation: "", status: "active" };
}
