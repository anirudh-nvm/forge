# Talking to Forge after the day is planned: design

Status: approved on 2026-12-22. Not built yet.

Items marked **(my call)** were not discussed with the owner. They are proposals to check while reading.

## Why

Days change. The moment someone is about to skip something is when they need a mentor most, and today Forge can only talk before the day is planned. After that there is an "adjust today" form that does not talk back and often gets it wrong. Tried offline on a sample day at 3:10 pm:

| You say | What it did |
|---|---|
| "add groceries for 30 minutes" | Put it at 2:00 pm, already past |
| "add dinner with priya at 8pm" | Put it at 2:00 pm |
| "move gym to 5pm" | Moved it to 7:00 pm |
| "make dsa 1 hour" | Did not understand |

The owner asked for "an option in the corner" after planning that asks whether they want to change or add something today, and opens "a similar chatbox with remaining time left before the new task and a brief summary of all tasks already in the schedule", which "takes input and handles accordingly".

Success: someone about to drop the gym talks to Forge first, and either keeps it in a form that fits or lets it go honestly.

## Goals

1. Talk to the mentor at any point in a planned day, by text, voice, photo or video.
2. Change today by talking: add, move, make longer or shorter, let go.
3. Times are always right: what the user said is kept exactly, and nothing lands in the past.
4. Nothing changes without a tap.

## Non-goals

- Planning other days.
- Forge starting the conversation itself.
- Changing calendar events.
- Keeping the chat after it closes. What matters is kept by memory.
- Replacing the session screen's "finished" and "need more time".

## It fails if

- The reply says one time and the plan shows another.
- A promise disappears or moves without being shown.
- It argues after the user has decided.

## Approaches considered

| | How | Trade-off |
|---|---|---|
| **1. The AI lists the changes, the phone sets the times (chosen)** | The mentor reply also carries a short list like "add dinner at 8pm". On-phone code places it. | Correct times and testable. Needs new placing code. |
| 2. Reopen the morning chat | Describe the whole day again and replan it. | Reuses everything. Can move things already done. |
| 3. Repair "adjust today" | Fix the form. | Least work. Still does not talk to you. |

## What the user sees

A small **talk to forge** button in the top right corner of Today, from the moment a day is planned until it is archived. It opens:

```
3:10 pm · 2h 50m free before gym
gym 6:00 · dsa 7:00 · call mom 9:00

want to change or add something today?

        dinner with priya at 8, and groceries

nice, say hi to priya. dsa was in that spot,
so have a look at this.

  + groceries   3:15 – 3:45
  ~ dsa         4:00 – 6:00   was 7:00
  + dinner      8:00 – 9:00
  dinner lands on dsa, so dsa moves earlier.
  [ update today ]
```

**The top lines** are worked out on the phone and stay current:
- Free now: `2h 50m free before gym`
- In the middle of something: `dsa until 5:00 · then gym 6:00`
- Nothing left: `nothing else planned today`
- Only what is still ahead is listed. More than four become `+ 2 more`.

**The card** always shows the total change since the chat opened, not just the last message. Tapping `update today` saves it, updates reminders, and the card becomes `today is updated.` The chat stays open.

**Leaving with an unsaved card** asks once: `leave without updating today?` **(my call)**

## Letting something go

When a message drops a promise, the mentor may push back once, using the record or the user's own reason. If they still want to let it go, the card shows it, and under it one optional question, `what got in the way?`, with the app's existing answers.

- It is recorded as let go, not deleted, so the record stays honest. As everywhere in the app, something let go on purpose is not offered again tomorrow.
- "Move it to tomorrow" takes it off today and Forge offers it again tomorrow, through the existing "carry it over?". **(added while planning)**
- Fixed events (college, a meeting) that are cancelled are simply removed: no push, no question, no record. They were not promises. **(changed while planning)**
- One extra answer, `added by mistake`, removes it with no record. **(my call)**
- If they mention being unwell or grieving, there is no push and no record quoted, as in the morning chat.

## How changes are placed

The AI returns up to 6 changes: `add`, `move`, `resize` or `drop`. Existing items are named by a short id it was given (`c1`), never by title. The phone ignores any change with an unknown id.

1. **A time the user gave is kept exactly.** The AI also returns the user's words for it, and the phone checks the time against them. If they do not match, Forge asks.
2. **A bare hour means the next one.** At 3:10 pm, "at 5" is 5 pm. The day runs until 4 am, as elsewhere in the app.
3. **Nothing goes in the past.** "at 2" when 2 pm has gone and 2 am is not plausible gets a question: `2 pm has gone. when instead?`
4. **No time given:** the first free space that fits, starting from the next five minutes, inside the part of the day they named, and before bedtime.
5. **No length given:** the same default lengths as the morning plan.
6. **Clashes:** the promise the user did not just mention moves to the nearest free space that fits. The card shows it.
7. **Never moved to make room:** finished items, the session in progress, calendar events, locked items, and anything the user gave a time to in this chat. Morning items the user gave a time to are locked, so they stay put too. The user can still move or drop a locked item by naming it, but never a calendar event.
8. **No space:** nothing is dropped. The card says what does not fit and asks what gives.
9. **Breaks** shrink or go before a promise moves.

The session in progress cannot be moved here. Forge says to finish it or ask for more time on its own screen.

## Keeping words and times in step

The AI does not know where the phone will put things, so its reply must not state a time the user did not say. A reply sentence that does is removed. The card and the line under it, both written by the phone, explain every move.

The AI must also never say today is changed. Only the card does, after the tap.

## If the day changes while they talk

A reminder may lead them to finish something mid-chat. When `update today` is tapped, the changes are placed again on the plan as it is now. If the result differs, the new card is shown and needs a new tap.

## Without a connection

Simple typed changes still work through the app's existing offline understanding: add, move, make longer or shorter, skip. They use the same placing rules and the same card, with a plain line instead of a mentor reply. Anything else gets `i can't think that through offline, but i can still add, move or skip something.` Voice, photo and video are kept to send again, as in the morning chat.

## What it replaces

- The "adjust today" page and its buttons go. Every place that opened it opens this chat, including "plan something for later" on an empty day.
- On a planned day with nothing to approve, the big bottom button goes too. The corner button is the one way in. **(my call)**
- The page's "i noticed something" questions go. Their answers were never saved. **(my call)**

## Building blocks

| Part | Job |
|---|---|
| `useMentorChat` (exists) | Messages, media, sending, memory lines. Gains a way to carry changes. |
| Mentor request (exists) | Gains an "after planning" mode: the plan with ids, the time now, and the list of changes in the answer. |
| `src/day/PlaceChanges.ts` | Pure: plan + changes + now gives the new plan, the card rows and any question. |
| `src/day/DayAhead.ts` | Pure: the top lines. |
| `TalkScreen` | The screen. |
| `ForgeContext.applyChanges` | Saves the plan, records it, updates reminders. |

Memory works here exactly as in the morning chat, with the same limits.

## Testing

- Placing: every rule above, the four failures at the top, midnight, a full day, an empty day.
- A plan that never loses a promise: many random days and changes, checking that every item is still there or listed as let go, that nothing overlaps, and that nothing finished has moved.
- Replies: a time the user did not say is removed.
- Live AI: adding, moving, dropping with and without a good reason, a photo of a changed timetable, Hinglish, being unwell.
- In the simulator: the whole flow, a finish mid-chat, offline, and large text.
