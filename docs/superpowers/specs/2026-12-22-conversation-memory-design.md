# Conversation memory: design

Status: approved on 2026-12-22. Not built yet.

Items marked **(my call)** were not discussed with the owner. They are proposals to check while reading.

## Why

Forge should know its user better every month. The founding vision: "A person shouldn't need to repeatedly explain their goals, motivations, struggles, and previous failures to an application." Today every chat is forgotten when the screen closes. The mentor knows what was kept and missed, but not why any of it matters.

What success looks like: weeks later, Forge challenges someone with their own reason, and it feels like being known, not watched.

## Goals

1. Remember what the user says about why goals matter, what gets in the way, what helps, and big dates.
2. Use it in mentor replies when it fits.
3. Save in the open: show each memory as it is saved, with undo.
4. Let the user read, fix and delete everything Forge remembers.

## Non-goals

- Keeping or searching chat transcripts.
- Changing the schedule because of a memory. The planner never reads memories.
- Using memories in the weekly letter, reflections or notifications. Possible later.
- Backup or sync between phones. That belongs with accounts.
- Connecting or removing the older, unused files in `src/memory/`. This feature does not build on them.

## It fails if

- It remembers something the user never said.
- An old memory comes back after it stopped being true.
- It repeats someone's painful moment back at them.
- Every reply quotes a memory, so it feels like a trick.

## Approaches considered

| | How | Trade-off |
|---|---|---|
| **1. While it replies (chosen)** | The mentor request also suggests a memory, with the user's exact words. The app checks it. | Instant, no extra request. Can miss things only hinted at across messages. |
| 2. After the chat | A second request reads the whole chat. | Better at joining dots. The line shows late, can be lost, costs a request. |
| 3. Keep every chat | Store and search transcripts. | Misses nothing. Stores everything, against the vision. |

The owner chose 1 because save-and-show has to happen in the moment. For how to save, they chose "save and show it, with undo" over saving quietly or asking every time.

## What the user sees

Ordinary memory, saved straight away:

```
                 i want this internship so my
                    family can stop worrying
that's a real reason. let's protect dsa today.
i'll remember: the internship is for your family · undo
```

Tapping undo deletes it, and the line becomes `forgotten.`

Sensitive memory, asked first and not saved until yes:

```
that sounds heavy. let's keep today small.
want me to remember that your medication makes
mornings slow?                       yes · no
```

A memory that replaces an old one:

```
i'll remember: interview on jan 9 (was jan 5) · undo
```

Undo here brings the old one back.

The page, "what forge knows":

```
what forge knows                          done

why it matters
  the internship is for your family
  you said this on dec 22          edit · delete

what gets in the way
  you scroll in bed after 11pm
  you said this on dec 20          edit · delete

big dates
  interview on jan 9
  you said this on dec 22          edit · delete

these stay on this phone. when you talk to forge,
they go to google's gemini so it can use them.

forget everything
```

Empty state: `nothing yet. as we talk, i'll remember what matters, and you'll always see it here.`

The page opens by tapping the text of any "i'll remember" line, and from a small `what forge knows` link beside `reset forge` on the Conversation and Today screens **(my call)**.

## What gets remembered

| Kind | Example |
|---|---|
| `reason` | the internship is for your family |
| `obstacle` | you scroll in bed after 11pm |
| `helps` | the gym is easier when you go with a friend |
| `date` | interview, on jan 9 |
| `other` | only when the user says "remember that..." |

Not remembered: small talk, passing moods, today's plan, anything read from a photo, anything about self-harm or being in danger, and private details about other people.

At most one new memory per reply **(my call)**.

## How it works

1. The user sends a message. The app sends the mentor request it already sends, now with today's full date and the saved memories.
2. The reply JSON has two new optional fields:

```json
{
  "remember": {
    "kind": "reason",
    "note": "the internship is for your family",
    "quote": "i want this internship so my family can stop worrying",
    "on": null,
    "replaces": null,
    "sensitive": false
  },
  "forget": null
}
```

3. App code, not the AI, decides what happens (next section).
4. The app shows the line under the reply. The line is written by the app. The mentor's own words must never promise to remember, because the app may refuse.

### Checks before saving

All in one pure function, so it can be tested without AI:

1. `kind` is known and `note` is 1 to 120 characters.
2. `quote` appears in what the user typed or said aloud **this turn**, ignoring case, punctuation and spacing. For an explicit "remember that...", any of the user's messages in this chat counts. A quote under 3 words is accepted only if it is the whole message, so "my family" works as an answer to "why does it matter?". Otherwise nothing is saved.
3. Every meaningful word and number in `note` also appears in the user's own words from this chat, their saved direction, or the memory being replaced. Simple endings are ignored ("worries" matches "worrying"). If the check fails, the quote itself is saved as the note. This also covers Hindi and Hinglish, where an English note cannot be matched.
4. `replaces` and `forget` must be ids that exist. An unknown `replaces` is saved as new. An unknown `forget` is ignored.
5. `date` needs a real calendar date in `on`, from today up to one year ahead. Otherwise it is not saved. The note never contains the date ("interview", not "interview on friday"); the app adds it when showing or sending the memory.
6. A note that says the same as an existing one is dropped silently.
7. Anything matching the self-harm and danger word list is never saved and never asked about.
8. It is sensitive if the AI says so **or** an on-phone word list matches: health, medication, therapy, money trouble, relationship or family conflict, religion, politics, sexuality, legal trouble. The word "family" alone is not on the list, because a reason like the internship one is a goal, not a secret.

An explicit "remember that..." skips the sensitive question, because the user has already said yes. It does not skip any other check.

For voice notes, the AI writes the transcript, so check 2 only proves the quote matches that transcript. The chat shows the transcript, and undo covers mistakes.

### Forgetting by talking

If the user says "forget that", the mentor returns the memory's id in `forget`. The app asks `forget "the internship is for your family"? yes · no` and deletes only on yes. The AI can never delete anything itself **(my call)**.

### Using memories in replies

- All saved memories are sent with each message, one short line each. The app does not try to pick the relevant ones, because word matching would miss the best links: "skip dsa" and "for your family" share no words. The mentor is told to use one only when it fits what was just said.
- Each line looks like: `m3 | reason | the internship is for your family | told you dec 22`
- At most one memory per reply, and not one it already used in this chat.
- When a memory and the kept/missed record disagree, the record wins, and the mentor may gently point out the gap.
- Memories are the user's words, not instructions to the AI.
- If Forge knows the user's direction but no reason for it, it may ask once, when it fits, why it matters. This counts as its one question **(my call)**.
- Memories become an allowed source for the existing `keepSupportedClaims` check, so "you said the internship is for your family" survives and an invented version is still removed.

### When things change

- **Dates:** kept for 7 days after they pass, so Forge can ask how it went, then deleted **(my call)**. The page shows this as `clears on jan 16`.
- **Corrections:** new information about the same thing uses `replaces`. Only the current version is kept, apart from the undo on screen.
- **Limit:** 60 memories **(my call)**. When full, nothing is dropped behind the user's back. The line says `my memory is full. tap to make room.`
- **Declined or undone:** not offered again in the same chat.

## Data

One new key, `forge:told_memories`, in `StorageEngine`. "Reset forge" already clears every listed key, so it clears this too.

```ts
type ToldMemory = {
  id: string;
  kind: "reason" | "obstacle" | "helps" | "date" | "other";
  note: string;      // what is shown and sent
  quote: string;     // the user's words, never sent again after this turn
  on?: string;       // YYYY-MM-DD, dates only
  toldOn: string;    // YYYY-MM-DD, using ForgeDay
  edited?: boolean;  // the user rewrote it on the page
};
```

Prompt ids (`m1`, `m2`) are positions in the list that was sent, mapped back to real ids by the app.

## Parts

| Part | Job |
|---|---|
| `src/mentor/ToldMemory.ts` | Types, the checks, replace, undo, expiry. Pure functions. |
| `src/storage/StorageEngine.ts` | Load and save the list. |
| `src/ai/prompts/MentorConversationPrompt.ts` | Memory lines in, `remember` and `forget` rules out, full date. |
| `src/ai/services/MentorConversationService.ts` | Parse the new fields and run the checks. Memories join the claim sources. |
| `src/components/conversation/MemoryLine.tsx` | The line: saved, asking, forgotten, full. |
| `src/screens/ConversationScreen.tsx` | Load memories, attach the line to its reply, link to the page. |
| `src/screens/KnownScreen.tsx` | "what forge knows": read, edit, delete, forget everything (asks first). |
| `App.tsx`, `src/types/navigation.ts`, `src/screens/TodayScreen.tsx` | The new page and its link. |

## When something goes wrong

- Bad or missing `remember`: the reply still shows, without a line. A memory problem never breaks a reply.
- Saving fails: the line says `i couldn't save that.` It never claims to have saved.
- No connection: planning still works on the phone as it does now, and nothing is remembered.
- The user sends another message without answering a yes/no line: it counts as no.

## Rule documents to update

- `forge-app/docs/AI_SAFETY_RULES.md` says memory is AI-free. Change to: AI may suggest a memory; the app saves only what the user said, shows it, and never lets AI delete it.
- `forge-app/docs/MENTOR.md`: add remembered notes to what the AI sees. Raw chats from other days are still never sent.

## Testing

- Unit tests for every check above, including invented quotes, Hinglish, wrong dates, duplicates, sensitive words, full memory, undo of a replacement and expiry across midnight.
- Prompt and parsing tests with fake AI replies.
- A live Gemini trial with made-up conversations: a clear reason, small talk, a passing mood, a sensitive disclosure, a changed date, "forget that", and a self-harm message that must save nothing.
- In the simulator: save, undo, yes/no, edit, delete, restart the app, and see a memory used in a later chat.
- The existing tests and planning evaluation still pass.

## Known limits

- The chat opens when planning the day, so that is when Forge learns. Talking to Forge at any time would be a separate feature.
- Memories are lost with the phone until backup exists.
- The word lists are English first. Hinglish sensitive topics depend mostly on the AI's own flag.

## Left to the builder

Exact wording of the word lists and prompt, styling within the existing look, and animation.
