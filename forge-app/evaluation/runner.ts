/**
 * What people type, run through the planner on the phone and compared with what
 * should happen: to plan a day, and to change one that is planned.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generatePlan } from "../src/brain/Brain";
import { placeChanges, type ChangeRow } from "../src/day/PlaceChanges";
import { answerOffline } from "../src/mentor/MentorChanges";
import { displayTitle, type Commitment } from "../src/types/commitment";
import type { TimelineItem, TimelineItemKind } from "../src/types/timeline";
import type { TodayPlan } from "../src/types/todayPlan";
import { parseTimeToMinutes } from "../src/utils/timeUtils";

type Day = { now: string; plan: string[] };
type Change = { id: string; day: string; input: string; expect: string[] };
type FirstPlan = { say: string; at?: string; agreed?: boolean; plan: string[] };
export type Evaluation = { days: Record<string, Day>; cases: Change[]; first: FirstPlan[] };
export type Result = { id: string; input: string; expect: string[]; actual: string[]; reply: string; pass: boolean };

const SIGN: Record<ChangeRow["kind"], string> = { added: "+", changed: "~", let_go: "-", removed: "-" };
const LINE = /^(.+?) (\d{1,2}:\d{2} [AP]M) – (\d{1,2}:\d{2} [AP]M)(?: (fixed|meal|anchor))?$/;

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "evaluation", name), "utf8"));

export function loadEvaluation(): Evaluation {
  return { ...read("planning.json"), first: read("firstPlans.json").cases };
}

/** "Gym 5:30 PM – 6:30 PM" */
function dayFrom(lines: string[]): TodayPlan {
  const items = lines.map((line) => {
    const m = line.match(LINE);
    if (!m) throw new Error(`can't read "${line}"`);
    const [, title, startTime, endTime, mark] = m;
    const kind: TimelineItemKind = mark === "meal" || mark === "anchor" ? mark : "commitment";
    const id = kind === "commitment" ? title.toLowerCase().replace(/\s+/g, "-") : `${kind}-${title.toLowerCase()}`;
    const anchorType = kind === "anchor" ? (title.toLowerCase() as TimelineItem["anchorType"]) : undefined;
    return { id, kind, title, startTime, endTime, locked: mark !== undefined, completed: false, priority: "medium" as const, anchorType };
  });
  return {
    unscheduled: [], status: "active",
    commitments: items.filter((i) => i.kind === "commitment").map(({ kind, anchorType, ...c }) => c),
    timeline: items,
  };
}

export function runChange({ days }: Evaluation, one: Change): Result {
  const plan = dayFrom(days[one.day].plan);
  const now = parseTimeToMinutes(days[one.day].now);
  const { changes, reply } = answerOffline(one.input, { plan, now, soFar: [] });
  const rows = placeChanges(plan, changes, now).rows.map((r) => (SIGN[r.kind] === "-" ? `- ${r.name}` : `${SIGN[r.kind]} ${r.name} ${r.time}`));
  const asked = reply.split(/(?<=[.!?])\s+/).filter((s) => s.endsWith("?")).map((s) => `? ${s}`);
  const actual = [...rows, ...asked];
  const same = (want: string, got: string) => (want.startsWith("? ") ? got.startsWith("? ") && got.includes(want.slice(2)) : want === got);
  const pass = actual.length === one.expect.length && one.expect.every((want) => actual.some((got) => same(want, got)));
  return { id: one.id, input: one.input, expect: one.expect, actual, reply, pass };
}

const name = (c: Commitment) => displayTitle(c).toLowerCase();
const from = (c: Commitment) => parseTimeToMinutes(c.startTime);
const until = (c: Commitment) => parseTimeToMinutes(c.endTime);

/** "gym: 1h, after 5:00 PM, before dinner" */
function lands(c: Commitment, where: string, all: Commitment[]): boolean {
  return where.split(", ").every((part) => {
    const exact = part.match(/^(\d.*?) – (\d.*)$/);
    if (exact) return c.startTime === exact[1] && c.endTime === exact[2];
    const long = part.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?$/);
    if (long) return until(c) - from(c) === Number(long[1] ?? 0) * 60 + Number(long[2] ?? 0);
    const [, side, what] = part.match(/^(after|before) (.+)$/) ?? [];
    if (!side) throw new Error(`can't read "${part}"`);
    const other = all.find((o) => name(o) === what);
    if (!/^\d/.test(what) && !other) return false;
    return side === "after" ? from(c) >= (other ? until(other) : parseTimeToMinutes(what)) : until(c) <= (other ? from(other) : parseTimeToMinutes(what));
  });
}

export function runFirstPlan({ say, at = "8:00 AM", agreed, plan: expect }: FirstPlan): Result {
  const now = parseTimeToMinutes(at);
  const { todayPlan } = generatePlan({ conversation: say, agreed, priorities: [], currentTime: new Date(2026, 11, 28, Math.floor(now / 60), now % 60) });
  const all = todayPlan.commitments;
  const actual = [...all.map((c) => `${name(c)}: ${c.startTime} – ${c.endTime}`), ...todayPlan.unscheduled.map((u) => `${u.title.toLowerCase()}: left out`)];
  const left = [...all];
  const met = expect.every((want) => {
    const [what, where] = want.split(/: (.*)/);
    if (where === "left out") return actual.includes(want);
    const i = left.findIndex((c) => name(c) === what && lands(c, where, all));
    return i >= 0 && left.splice(i, 1).length === 1;
  });
  return { id: at === "8:00 AM" ? "" : at, input: say, expect, actual, reply: "", pass: met && actual.length === expect.length };
}

export function runEvaluation(evaluation = loadEvaluation()): { results: Result[]; passRate: number } {
  const quiet = console.log;
  console.log = () => {};
  try {
    const results = [...evaluation.cases.map((c) => runChange(evaluation, c)), ...evaluation.first.map(runFirstPlan)];
    return { results, passRate: results.filter((r) => r.pass).length / results.length };
  } finally {
    console.log = quiet;
  }
}

export function summarize({ results, passRate }: ReturnType<typeof runEvaluation>): string {
  const failed = results.filter((r) => !r.pass);
  return [
    `Planning evaluation: ${results.length - failed.length}/${results.length} passed (${(passRate * 100).toFixed(1)}%)`,
    ...failed.map((r) => `  FAIL ${r.id ? `${r.id} ` : ""}"${r.input}"\n         expected ${JSON.stringify(r.expect)}\n         got      ${JSON.stringify(r.actual)}`),
  ].join("\n");
}
