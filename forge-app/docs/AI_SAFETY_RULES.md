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
- ❌ **Override deterministic systems** — Scheduler, Validator, Trust, Patterns are AI-free
- ❌ **Decide what is remembered** — AI may suggest a memory; the app saves only what the user really said, shows it, and lets them undo it
- ❌ **Delete a memory** — only the user's tap does that
- ❌ **Silently change plans** — every change requires user action
- ❌ **Invent commitments** — only extract what user expressed
- ❌ **Infer attendance** — never assume user attended/missed without explicit outcome

## Architecture Enforcement

```
Conversation (AI) → Validator → ConversationAnalysis → Scheduler (deterministic) → Plan
                           ↑
                    AI output validated,
                    retry once, then
                    fallback to regex parser
```

## Contract Enforcement

The `ConversationContract` is the single truth. Any field not in the schema is discarded. Missing required fields = validation failure.

## Fallback Chain

1. AI extraction (with validation + retry)
2. Deterministic regex parser (existing pipeline)
3. User clarification (if both fail)

## Explainability

Every extracted item carries `source: "user" | "memory" | "assumption" | "scheduler" | "planning_profile"`.

UI shows: "I scheduled DSA after lunch because you asked for it after lunch." (source: user)
Not: "I scheduled DSA after lunch." (no source)

## The AI key and the server

- No AI key goes in the app, ever. Anything with `EXPO_PUBLIC_` can be read by anyone who has the app. `npm run check:keys` builds the app and searches it.
- The app reaches the AI only through Forge's server (`/server`), with an invite code.
- The server never reads, stores or logs what people say.
- When the AI can't answer, someone who sounds in danger gets words of care. Never a schedule, and never a message about codes or limits.
