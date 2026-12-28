# Talk After Planning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After the day is planned, the user can talk to Forge at any time and change today, with correct times and nothing changed until they tap.

**Architecture:** The mentor request gains an "after planning" mode that returns a list of changes. A pure function on the phone places them on the plan and describes the result. A new screen shows the chat, the top lines and the card. It replaces the "adjust today" page.

**Tech Stack:** Expo SDK 57, React Native 0.86, TypeScript, Gemini, vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-talk-after-planning-design.md`

## Global Constraints

- All paths are inside `forge-app/`. Run commands from there.
- Read https://docs.expo.dev/versions/v57.0.0/ before using an Expo API not already used in the app. No new dependencies.
- The AI only suggests changes. The phone sets every time. Only a tap on `update today` changes the plan.
- Times are compared with `parseTimeToMinutes`, `formatTime` and `dayMinutesNow` from `src/utils/timeUtils.ts`. After midnight counts as the end of today (1 AM is 1500).
- User-facing text is lowercase and copied exactly from the spec.
- At most 6 changes per message. Automatic placing starts at the next five minutes and ends by 11:00 PM; a time the user gives may be as late as 4 AM.
- Work on a new branch, `claude/talk-after-planning`, cut from `claude/conversation-memory`. Commit locally only if the owner agreed. Never push without being asked.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. The user finishes or starts something while the chat is open: `update today` never undoes that, and never moves the session in progress. (Tasks 1, 5)
2. Two items share a name ("dsa" in two sessions): the right one changes, and the card says which by its old time. (Tasks 1, 2)
3. It is past midnight, or the day has no room left: no time in the past, no silent drop, a clear question. (Task 1)
4. Changing their mind in the chat ("actually keep the gym", "no, 9 not 8"): the card matches the last thing said. (Tasks 1, 3)
5. Double tap on `update today`, or leaving while Forge is thinking: applied once, or not at all. (Task 5)

---

### Task 1: Placing changes on the day

**Files:**
- Create: `src/day/PlaceChanges.ts`
- Test: `tests/placeChanges.test.ts`

**Interfaces:**
- Consumes: `TodayPlan`, `Commitment`, `isKept`; `getDefaults` from `src/brain/pipeline/EventDefaults.ts`.
- Produces:

```ts
export type DayPart = "morning" | "afternoon" | "evening";
export type DayChange =
  | { type: "add"; title: string; start?: number; part?: DayPart; minutes?: number }
  | { type: "move"; id: string; start?: number; part?: DayPart; shift?: number }
  | { type: "resize"; id: string; minutes: number }
  | { type: "drop"; id: string; reason?: MissReason; mistake?: boolean; tomorrow?: boolean };
/** Minutes are day minutes: 18 * 60 is 6 PM, 25 * 60 is 1 AM tonight. */
export type ChangeRow = {
  kind: "added" | "changed" | "let_go" | "removed";
  id: string; name: string; time: string; was?: string;
  /** Moved by Forge to make room, not asked for. */
  madeRoom?: boolean;
};
export type Placed = {
  plan: TodayPlan;
  rows: ChangeRow[];
  /** One line on what moved and why, or "". */
  because: string;
  /** What could not be done, as a question to the user, or null. */
  question: string | null;
};
export function placeChanges(plan: TodayPlan, changes: DayChange[], now: number, activeId?: string): Placed;
/** Later changes win: one entry per item, and an added item can be moved, resized or dropped again. */
export function mergeChanges(soFar: DayChange[], next: DayChange[]): DayChange[];
```

Added items get the id `added-<title-slug>`, made unique with `-2`, `-3`. `mergeChanges` gives them that id, so later messages can name them. Default length is `getDefaults(title)?.defaultDurationMinutes ?? 60`.

- [ ] **Step 1: Write the failing tests.** Use a helper `day([title, "6:00 PM", "7:00 PM", over?], ...)` that builds a `TodayPlan` with matching timeline items. `NOW` is `15 * 60 + 10`.

| Test | Changes | Expected |
|---|---|---|
| groceries, no time | add 30 min | `3:10 PM – 3:40 PM`; at 3:11 it is `3:15 PM` |
| dinner at 8, nothing there | add start 1200 | `8:00 PM – 9:00 PM` |
| gym to 5 | move start 1020 | `5:00 PM – 6:00 PM`, `was` is `6:00 PM` |
| push gym by 30 minutes | move shift 30 | `6:30 PM` |
| dsa 1 hour | resize 60 | starts at the same time, ends an hour later |
| dinner at 8 on flexible dsa 7 to 9 | add start 1200 | dsa moves to the nearest free 2 hours, row has `madeRoom`, `because` is `dinner lands on dsa, so dsa moves earlier.` |
| dinner at 8 on locked dsa | add start 1200 | plan unchanged, question `dsa is at 7:00 PM and you set that time. which one gives?` |
| calendar item (`cal-1`) moved or dropped | move, drop | plan unchanged, question `meeting is on your calendar, so i can't change it here.` |
| start in the past | add start 840 | plan unchanged, question `2 pm has gone. when instead?` |
| no room before 11 PM | add 300 min | plan unchanged, question starts `there's no room for` |
| finished item, or `activeId`, named or in the way | move, drop, add | it keeps its time; named active item gives `you're in the middle of dsa. finish it, or ask for more time there.` |
| drop flexible | drop with reason | still in `commitments` with `completed: true, outcome: "skipped", missReason`; row `let_go` |
| drop with `tomorrow` | drop | `completed: true, outcome: "notCompleted"`, so `unkeptPromises` offers it again; row `let_go`, `because` is `i'll ask you about gym tomorrow.` |
| drop with `mistake` | drop | gone from `commitments` and `timeline`; row `removed` |
| drop locked, not calendar | drop | gone, row `removed`, no question |
| two called dsa, drop the second id | drop | the first is untouched, row `time` is the second's |
| 1:00 AM (`now` 1500), no time given | add 30 min | question starts `there's no room for`; with start 1530 it is `1:30 AM – 2:00 AM` |
| break between two items | add into it | break shrinks or goes, no promise moves |
| unknown id | move `zzz` | no rows, no question |
| merge: drop gym, then move gym | mergeChanges | only the move is left |
| merge: add dinner at 8, then move it to 9 | mergeChanges | one add with start 1260 |

Then one property test with a seeded generator, 500 random days and 1 to 6 random changes each:

```ts
for (const c of before.commitments) {
  const after = placed.plan.commitments.find((x) => x.id === c.id);
  const removed = placed.rows.some((r) => r.id === c.id && r.kind === "removed");
  expect(!!after || removed).toBe(true);
  if (c.completed || c.id === activeId || c.id.startsWith("cal-")) expect(after).toEqual(c);
}
expectNoOverlap(placed.plan.commitments.filter((c) => !placed.rows.some((r) => r.id === c.id && r.kind === "let_go")));
expect(placeChanges(before, changes, now, activeId)).toEqual(placed);
```

- [ ] **Step 2: Run them.** `npx vitest run tests/placeChanges.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Order: drops, then resizes and moves, then adds with a time, then adds without. Items in the way that may move go to the free space whose start is nearest to where they were, latest chosen last on a tie. If any one change cannot be placed, leave that change out, keep the others, and ask about it. Rebuild `timeline` from the commitments, keeping anchors and meals, and shrinking or removing breaks, buffers and recovery that are covered. Never mutate the input.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: place changes on a planned day`

### Task 2: The top lines and simple typed changes

**Files:**
- Create: `src/day/DayAhead.ts`, `src/day/ChangesFromText.ts`
- Test: `tests/dayAhead.test.ts`, `tests/changesFromText.test.ts`

**Interfaces:**
- Consumes: `DayChange` (Task 1); `understandIntent` (`src/ai/IntentEngine.ts`) for which item and which kind of change; `extractTimes`.
- Produces:

```ts
export function dayAhead(plan: TodayPlan, now: number, activeId?: string): { now: string; next: string };
/** Day minutes for a spoken time, as the next one after `now`. null if it is not a time. */
export function nextTime(said: string, now: number): number | null;
export function changesFromText(text: string, plan: TodayPlan, now: number): DayChange[];
```

- [ ] **Step 1: Write the failing tests.**

`dayAhead` at 3:10 PM with gym 6, dsa 7, call mom 9:
`{ now: "3:10 pm · 2h 50m free before gym", next: "gym 6:00 · dsa 7:00 · call mom 9:00" }`. In the middle of dsa until 5 with gym at 6: `now` is `dsa until 5:00 · then gym 6:00`. Nothing left: `now` is `3:10 pm · nothing else planned today`, `next` is `""`. Six ahead: four, then `+ 2 more`. Finished and let-go items are never listed. An `activeId` that ran past its end is still "in the middle" of it.

`nextTime` at 3:10 PM: `"5"` 1020, `"at 8pm"` 1200, `"8"` 1200, `"2"` 1560 only when it is 1:10 AM or later that night, otherwise 840 (so placing asks), `"2am"` 1560, `"noon"` 720, `"soon"` null.

`changesFromText` at 3:10 PM on the same day:

| Text | Changes |
|---|---|
| add groceries for 30 minutes | add groceries, 30 |
| add dinner with priya at 8pm | add `dinner with priya`, start 1200 |
| move gym to 5pm | move gym, start 1020 |
| push gym by 30 minutes | move gym, shift 30 |
| make dsa 1 hour | resize dsa, 60 |
| skip gym and add reading for 20 minutes | drop gym; add reading, 20 |
| i'm exhausted | none |
| move gym to tomorrow | drop gym, `tomorrow` |

- [ ] **Step 2: Run them.** Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Do not change `IntentEngine`: other screens and the evaluation use it. Read lengths and times from the text here when it gets them wrong.
- [ ] **Step 4: Run them, and `npm run eval:ci`.** Expected: PASS, and 98 or more.
- [ ] **Step 5: Commit.** `feat: say what is ahead, and read simple changes offline`

### Task 3: Teaching the mentor to change today

**Files:**
- Modify: `src/ai/prompts/MentorConversationPrompt.ts`, `src/ai/services/MentorConversationService.ts`
- Test: `tests/mentorChanges.test.ts`

**Interfaces:**
- Consumes: `DayChange`, `mergeChanges`, `nextTime`.
- Produces: `MentorConversationContext.planned?: { plan: TodayPlan; now: number; activeId?: string; soFar: DayChange[] }` and `MentorTurn.changes: DayChange[]` (empty in the morning chat).

The answer gains `"changes": [{"do": "add|move|resize|drop", "id": "c1", "title": "...", "time": "20:00", "said": "at 8", "part": "...", "minutes": 30, "tomorrow": false}]`, asked for only when `planned` is set. In that mode `day` is not asked for. The plan is sent as `c1 | dsa | 7:00 PM to 9:00 PM | flexible`, with `fixed`, `calendar`, `finished` or `happening now` as the last part, plus the changes agreed so far.

- [ ] **Step 1: Write the failing tests.**
  - Without `planned`, the prompt is byte-for-byte what it was (snapshot taken before the change).
  - With it, the prompt has the lines above and does not have the "today's plan" rules for `day`.
  - `c2` becomes the second item's real id. An unknown id, an unknown `do`, or a change past the sixth is ignored.
  - `time` "20:00" with `said` "at 8" is start 1200. `said` that the user did not say, or that disagrees with `time`, drops the time and sets the reply to end with `what time did you want for dinner?`
  - A reply sentence with a clock time the user did not say this turn or earlier, and that is not an unchanged item's time in the plan, is removed. "okay, 8 it is" stays when they said 8.
  - `i've moved it`, `i updated your day` and `it's done` are removed.
  - Unwell or in danger: `changes` still work, but no record is quoted (existing rules).
  - The prompt says: push back at most once on a drop, never on a fixed item, and accept the answer.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them with `tests/mentorConversation.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: let the mentor suggest changes to today`

### Task 4: Saving the change

**Files:**
- Modify: `src/context/ForgeContext.tsx`
- Create: `src/day/ApplyChanges.ts`
- Test: `tests/applyChanges.test.ts`

**Interfaces:**
- Produces:

```ts
/** Places the changes on the plan as it is now. "changed" means the result is not what was shown. */
export function confirmChanges(current: TodayPlan, shown: Placed, changes: DayChange[], now: number, activeId?: string):
  { ok: true; plan: TodayPlan } | { ok: false; placed: Placed };
// in ForgeContext
applyChanges(changes: DayChange[], shown: Placed): Promise<{ ok: true } | { ok: false; placed: Placed }>;
setLetGoReason(commitmentId: string, reason: MissReason | "mistake"): void;
```

- [ ] **Step 1: Write the failing tests.** Same plan and rows: `ok`. Gym finished in between: not `ok`, and the new card leaves gym alone. Same plan ten minutes later with groceries now starting later: not `ok`. Applying twice gives the same plan as once.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read the plan from a ref inside `applyChanges`, not from the render. On success set the plan, call `recordSkipped` for each let-go item and `recordAdjustment` for the rest, and call `schedulePlanReminders` with unfinished items only. Letting go moves the trust score exactly as skipping a session does. Do not touch `currentSession`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: update today from a conversation`

### Task 5: The screen, and one way in

**Files:**
- Create: `src/screens/TalkScreen.tsx`, `src/components/conversation/ChangeCard.tsx`, `src/components/conversation/ChatThread.tsx`
- Modify: `src/hooks/useMentorChat.ts`, `src/screens/ConversationScreen.tsx` (use `ChatThread`), `src/screens/TodayScreen.tsx`, `src/day/MoreTime.ts`, `src/types/navigation.ts`, `App.tsx`
- Delete: `src/screens/AdjustmentScreen.tsx`, `src/engine/AdjustmentSuggestions.ts`, `ForgeContext.adjustFromText`, and only what nothing else uses after that (check each with a search)
- Test: `tests/changeCard.test.ts`; update `tests/moreTimeAndDayEnd.test.ts`

**Interfaces:**
- `useMentorChat.send` accepts `planned` in its context. The hook returns `changes: DayChange[]` and `setChanges`.
- `ChatThread` takes `messages`, `thinking`, `onAnswer`, `onOpenKnown`: the list the two chats share.
- `cardLines(placed: Placed): { mark: "+" | "~" | "–"; name: string; time: string; was?: string }[]`, exported from `src/day/PlaceChanges.ts` so it can be tested without a screen.

- [ ] **Step 1: Write the failing tests** for `cardLines` (added, changed with `was 7:00`, let go) and for the new message in `MoreTime`: `... finish here, or talk to forge.`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Build the screen.** Top lines refresh every 30 seconds and when the plan changes. First message: `want to change or add something today?` Card button `update today`, disabled from the first tap until it answers. After it: `today is updated.` For each let-go row, `what got in the way?` with `MISS_REASONS` and `added by mistake`, before or after the tap. Back with an unsaved card asks `leave without updating today?` with `stay` and `leave`, using `navigation.addListener("beforeRemove")`.
- [ ] **Step 4: Offline.** When `send` returns `"unavailable"`, use `changesFromText`. With changes, answer `here's what i can do.` With none, answer `i can't think that through offline, but i can still add, move or skip something.`
- [ ] **Step 5: One way in.** `talk to forge` in the top right of Today for draft, active and completed plans. Remove the three "adjust today" buttons. `plan something for later` opens the chat. `looks good` stays.
- [ ] **Step 6: Run everything.** `npx vitest run`, `npx tsc --noEmit`, `npx expo lint` (0 errors). Expected: PASS.
- [ ] **Step 7: Commit.** `feat: talk to forge after the day is planned`

### Task 6: Try it for real

- [ ] **Step 1: Live AI trial** in a temporary test file, under a minute, paced for the rate limit: add with and without a time, move, "actually make it 9", drop with a weak reason then insisting, drop because unwell, cancelled class, a photo of a changed timetable, Hinglish, a question that changes nothing. Pass: right changes every time, at most one push, no time in a reply that the user did not say.
- [ ] **Step 2: Simulator:** the spec's example from start to `today is updated.`; Today shows it after a restart; finish something mid-chat; leave with an unsaved card; offline; past midnight; large text.
- [ ] **Step 3: Docs.** Update `docs/MENTOR.md` and `docs/AI_SAFETY_RULES.md`: the AI suggests changes, the phone places them, a tap applies them.
- [ ] **Step 4: Final check.** Full tests, types, lint and `npm run eval:ci` (98 or more). Commit.
