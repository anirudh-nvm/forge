# AI Safety Rules

These rules are non-negotiable. They define what AI may and may never do in Forge.

## AI MAY

- ✅ **Extract** structured data from natural language
- ✅ **Clarify** ambiguous input with targeted questions
- ✅ **Rewrite** user input for clarity (with user confirmation)
- ✅ **Summarize** conversations for weekly review
- ✅ **Explain** scheduler decisions in human language
- ✅ **Suggest** experiments based on patterns
- ✅ **Reflect** on progress and patterns

## AI MAY NEVER

- ❌ **Schedule** — never assign times, order events, or resolve conflicts
- ❌ **Calculate trust** — trust is deterministic, earned through follow-through
- ❌ **Modify identity** — Life Directions, Goals, Projects are user-owned
- ❌ **Change experiments** — experiments are proposed, user chooses
- ❌ **Adapt automatically** — every adaptation requires explicit user approval
- ❌ **Move commitments** — AI may suggest a change; `PlaceChanges` decides the times, and only the user's tap on "update today" applies it
- ❌ **Override deterministic systems** — Planning, Trust and Patterns are AI-free
- ❌ **Decide what is remembered** — AI may suggest a memory; the app saves only what the user really said, shows it, and lets them undo it
- ❌ **Delete a memory** — only the user's tap does that
- ❌ **Silently change plans** — every change requires user action
- ❌ **Invent commitments** — only extract what user expressed
- ❌ **Infer attendance** — never assume user attended/missed without explicit outcome

## Architecture Enforcement

```
Their words ──────────────→ ReadPlan → Scheduler → Plan          (on the phone, no AI)
     │                                                ↑
     └→ Mentor (AI) → changes, checked → PlaceChanges → the card → their tap
```

The mentor's answer is checked before anything uses it. What doesn't fit is dropped, a claim about their past that the evidence doesn't support is removed, and a change becomes a suggestion they can see.

## When The AI Can't Answer

1. Try again, for as long as someone would wait
2. Understand what they typed on the phone, without AI
3. Say so, and keep what they wrote or recorded

Planning never needs the AI.

## Explainability

"Why this time" says only what is true, and what they said comes first.

UI shows: "gym is in the evening, as you asked."
Not: "evenings are your best time for gym." (nothing behind it)

## The AI key and the server

- No AI key goes in the app, ever. Anything with `EXPO_PUBLIC_` can be read by anyone who has the app. `npm run check:keys` builds the app and searches it.
- The app reaches the AI only through Forge's server (`/server`), with an invite code.
- The server never reads, stores or logs what people say.
- When the AI can't answer, someone who sounds in danger gets words of care. Never a schedule, and never a message about codes or limits.
