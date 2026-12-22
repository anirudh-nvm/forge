# Key Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take the AI key out of the Forge app by sending every AI request through a small server that checks an invite code.

**Architecture:** A Cloudflare Worker in `server/` checks a code against D1, counts the request in one statement, and streams the body to Gemini and the answer back. In the app, `GeminiProvider` keeps its fallbacks and parsing but talks to the server with the saved code. All key settings go.

**Tech Stack:** Cloudflare Workers, D1, wrangler 4, `@cloudflare/vitest-plugin`, vitest 4; Expo SDK 57, React Native, TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-22-key-server-design.md`

## Global Constraints

- No AI key in the app, in any build. No new app libraries.
- The server never logs, and never reads or parses a request body. `observability.enabled` is `false`.
- Limits per code per UTC day: 300 requests, 60 of them over 200 KB. Nothing over 25 MB. No stated size: refused.
- Codes look like `forge-7kqm-2xvd`. Letters and digits are `23456789abcdefghjkmnpqrstuvwxyz`. Only a SHA-256 fingerprint is stored.
- App copy is lowercase and exactly as in the spec.
- Read https://docs.expo.dev/versions/v57.0.0/ before using an unfamiliar Expo API.
- Run node tools from the copy outside iCloud. Local commits only. Deploying, creating the database and pushing each need the owner's yes. The owner enters the Gemini key; nobody else sees it.

## Review Focus

1. Many requests at once with one request left: exactly one gets through (Task 1).
2. A code switched off mid-chat: the message is still answered offline and nothing typed is lost (Task 4).
3. Gemini busy (its own 429) against our daily limit: only the first tries the other model (Tasks 2 and 3).
4. Someone in danger with a switched-off code or a used-up limit: care only, no notice about codes (Task 4).
5. A code pasted with capitals, spaces or no dashes works (Tasks 1 and 4).

---

### Task 1: Codes and counting

**Files:** Create `server/package.json`, `server/tsconfig.json`, `server/wrangler.jsonc`, `server/vitest.config.ts`, `server/migrations/0001_codes.sql`, `server/src/codes.ts`, `server/test/apply-migrations.ts`, `server/test/codes.test.ts`; modify root or app `.gitignore` for `server/.dev.vars`, `server/.wrangler`, `server/node_modules`.

**Interfaces – Produces:**
- `normalizeCode(typed: string): string | null`, `newCode(): string`, `fingerprint(code: string): Promise<string>`
- `isOn(db: D1Database, hash: string): Promise<boolean>`
- `count(db: D1Database, hash: string, day: string, large: boolean): Promise<boolean>` (false when a limit is reached)
- `DAILY_LIMIT = 300`, `DAILY_LARGE_LIMIT = 60`

- [ ] **Step 1: Set up the folder.** Tables: `codes(hash TEXT PRIMARY KEY, label TEXT NOT NULL, is_on INTEGER NOT NULL DEFAULT 1, made_on TEXT NOT NULL)` and `usage(hash TEXT, day TEXT, total INTEGER NOT NULL, large INTEGER NOT NULL, PRIMARY KEY (hash, day))`. The setup file calls `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`.
- [ ] **Step 2: Write failing tests**

```ts
it.each(["forge-7kqm-2xvd", " FORGE 7KQM 2XVD ", "7kqm2xvd", "forge7kqm2xvd"])("reads %s", (typed) =>
  expect(normalizeCode(typed)).toBe("forge-7kqm-2xvd"));
it.each(["", "forge-7kqm", "forge-7kqm-2xv0", "x".repeat(5000)])("refuses %s", (typed) => expect(normalizeCode(typed)).toBeNull());
it("makes codes that read back", () => { const c = newCode(); expect(normalizeCode(c)).toBe(c); });
it("lets exactly the last one through", async () => {
  await env.DB.prepare("INSERT INTO usage VALUES (?, ?, 299, 0)").bind("h", "2026-12-22").run();
  const all = await Promise.all(Array.from({ length: 20 }, () => count(env.DB, "h", "2026-12-22", false)));
  expect(all.filter(Boolean)).toHaveLength(1);
});
it("stops large ones at 60 but still lets words through", async () => {
  await env.DB.prepare("INSERT INTO usage VALUES (?, ?, 60, 60)").bind("h", "2026-12-22").run();
  expect(await count(env.DB, "h", "2026-12-22", true)).toBe(false);
  expect(await count(env.DB, "h", "2026-12-22", false)).toBe(true);
  expect(await count(env.DB, "h", "2026-12-23", true)).toBe(true);
});
```

- [ ] **Step 3: Run `npx vitest run` in `server/`.** Expected: FAIL, `codes` not found.
- [ ] **Step 4: Implement.** Random letters come from `crypto.getRandomValues` without modulo bias. Counting is one statement:

```sql
INSERT INTO usage (hash, day, total, large) VALUES (?1, ?2, 1, ?3)
ON CONFLICT (hash, day) DO UPDATE SET total = total + 1, large = large + ?3
WHERE total < 300 AND large + ?3 <= 60 RETURNING total
```

- [ ] **Step 5: Run again.** Expected: PASS. Commit `feat(server): invite codes with daily limits`.

### Task 2: Passing requests to Gemini

**Files:** Create `server/src/index.ts`, `server/test/ask.test.ts`.

**Interfaces**
- Consumes: everything Task 1 produces.
- Produces: `handle(request: Request, env: Env, send?: typeof fetch): Promise<Response>`; `Env = { DB: D1Database; GEMINI_API_KEY: string; FAST_MODEL: string; MAIN_MODEL: string }`. HTTP: `GET /v1/code` → `200 {"ok":true}`; `POST /v1/ask/fast|main`. Our errors are `{"error": "bad_code" | "daily_limit" | "too_big" | "unavailable" | "not_found"}` with 401, 429, 413, 503, 404. A missing size is `411 {"error":"too_big"}`.

- [ ] **Step 1: Write failing tests** with a fake `send` that records its request:
  - no code, unknown code, switched-off code → 401, `send` never called
  - `/v1/ask/fast` goes to `https://generativelanguage.googleapis.com/v1beta/models/${FAST_MODEL}:generateContent` with `x-goog-api-key`, the same body, and without `x-forge-code` or the caller's address
  - `main` uses `MAIN_MODEL`; `/v1/ask/other`, `/v1beta/models/x` and `GET /v1/ask/fast` → 404
  - 25 MB + 1 → 413, no `Content-Length` → 411, neither counted
  - Gemini 200, 400, 429, 503 pass through with the same status and body
  - Gemini 401 or 403, or 400 containing `API_KEY_INVALID` → `503 unavailable` (only an error answer may be read)
  - `send` throwing → `503 unavailable`
  - used-up limit → `429 daily_limit`, `send` never called
  - spies on every `console` method are never called; no answer contains the key or the code
  - `GET /v1/code` is not counted
- [ ] **Step 2: Run.** Expected: FAIL, `handle` not found.
- [ ] **Step 3: Implement `handle` and the default export.** Order: address, code, size, count, send. Pass `request.body` straight through. `Content-Length` for the forwarded stream isn't documented, so a test checks the whole 19 MB arrives; use `FixedLengthStream` if it needs it. Defaults: `gemini-flash-lite-latest`, `gemini-flash-latest`.
- [ ] **Step 4: Run.** Expected: PASS. Then `npx wrangler dev` with a made-up key in `.dev.vars`: a local request with a code gets `503 unavailable`.
- [ ] **Step 5: Add a `server` job to `.github/workflows/ci.yml`** (Node 24, `npm ci`, tests, type-check). Commit `feat(server): pass requests to gemini behind a code`.

### Task 3: The app talks to the server

**Files:** Create `forge-app/src/ai/InviteCode.ts`, `forge-app/tests/inviteCode.test.ts`; modify `src/ai/providers/GeminiProvider.ts`, `src/ai/config/env.ts`, `src/ai/services/index.ts`, `src/ai/AIClient.ts`, `src/ai/index.ts`, `src/ai/types/AIResponse.ts`, `src/storage/StorageEngine.ts`, `.env.example`, `tests/aiclient.test.ts`, `tests/aiServices.test.ts`, `tests/mentorConversation.test.ts`; delete `src/ai/providers/OpenAIProvider.ts`, `src/mentor/ReflectionEngine.ts` and only the tests of those two.

**Interfaces – Produces:**
- `InviteCode`: `load(): Promise<void>`, `current(): string | null`, `status(): "none" | "on" | "off"`, `try(typed: string): Promise<"ok" | "unknown" | "unreachable">` (saves only on `ok`), `recheck(): Promise<void>`, `turnedOff(): void`, `subscribe(fn): () => void`
- `ProviderConfig = { serverUrl?: string; code?: () => string | null }`
- `InviteCodeError` and `DailyLimitError`, both extending `AIProviderError`
- `EXPO_PUBLIC_FORGE_SERVER_URL`, the only AI setting besides the developer panel

- [ ] **Step 1: Write failing tests**
  - `fast` asks `/v1/ask/fast`, then `/v1/ask/main`, then `fast` again; others `main`, then `fast`; the header is `x-forge-code` and no request has `x-goog-api-key`
  - `429 {"error":"daily_limit"}` → `DailyLimitError` after one request; `429` from Gemini → the other model
  - `401 bad_code` → `InviteCodeError`, one request, status becomes `off`, the code stays saved
  - `jsonWithRetry` retries neither error
  - a code added after start makes `isConfigured()` true without a new provider
  - `try` with no connection → `unreachable`, nothing saved; `recheck` with no connection changes nothing; `recheck` turns an `off` code back on
  - `StorageEngine.clearAll()` keeps the code
  - no file in `src` contains `API_KEY`, `x-goog-api-key` or `api.openai.com`
- [ ] **Step 2: Run.** Expected: FAIL, `InviteCode` not found.
- [ ] **Step 3: Implement.** Storage key `forge:invite_code`, kept outside `KEYS` so a reset keeps it. `warmup()` becomes `recheck()`. `canAttach` in `ConversationProvider` follows `subscribe`. The error messages must not contain "timeout", "network" or "fetch", which `RetryEngine` matches on.
- [ ] **Step 4: Run the whole app suite, type-check, lint and `eval:ci`.** Expected: PASS, evaluation 98 or more.
- [ ] **Step 5: Commit** `feat: talk to the ai through forge's server`.

### Task 4: What people see

**Files:** Create `forge-app/src/screens/onboarding/OnboardingCode.tsx`, `forge-app/tests/codeNotice.test.ts`; modify `App.tsx`, `src/types/navigation.ts`, `OnboardingWelcome.tsx`, `TodayScreen.tsx`, `KnownScreen.tsx`, `src/hooks/useMentorChat.ts`, `src/ai/GracefulFailure.ts`, `src/ai/services/MentorConversationService.ts`, `ConversationScreen.tsx`, `TalkScreen.tsx`.

**Interfaces**
- Consumes: `InviteCode`, `InviteCodeError`, `DailyLimitError` from Task 3.
- Produces: route `OnboardingCode: { from: "welcome" | "today" }`; `codeNotice(failure, alreadySaid: boolean, theirWords: string): string | null` in `src/ai/InviteCode.ts`. `MentorTurnResult` failures carry `kind: "code_off" | "daily_limit"` when that is the cause, added to `FailureKind`. A code already known to be `off` gives `code_off` too, without a request, so the next chat says it once more. No code at all stays `unconfigured` and says nothing.

- [ ] **Step 1: Write failing tests**

```ts
expect(codeNotice("code_off", false, "add gym at 6")).toBe("your invite code has stopped working, so i'm keeping it simple for now.");
expect(codeNotice("daily_limit", false, "add gym at 6")).toBe("we've talked a lot today. i'll keep it simple until tomorrow.");
expect(codeNotice("daily_limit", true, "add gym at 6")).toBeNull();
expect(codeNotice("code_off", false, "i want to die")).toBeNull();
```

  Plus: after either failure a typed line is still handled offline, and an attachment is given back with the notice instead of "try again in a moment".
- [ ] **Step 2: Run.** Expected: FAIL, `codeNotice` not found.
- [ ] **Step 3: Implement.** The code screen follows `OnboardingName`'s layout, takes a pasted code, disables `continue` while checking, and returns to Today when opened from there. Today's row shows `invite code` while `status()` isn't `on`. "What forge knows" adds `they pass through forge's server, which keeps nothing.`
- [ ] **Step 4: Run every check, then the simulator** against `wrangler dev`: wrong code, right code, no connection, not now, adding it later, switched off mid-chat, very large text. Expected: the spec's words in each case.
- [ ] **Step 5: Commit** `feat: ask for an invite code`.

### Task 5: Running it, and proving no key ships

**Files:** Create `server/scripts/invite.mjs`, `server/test/invite.test.ts`, `server/README.md`, `forge-app/scripts/check-no-keys.sh`; modify `docs/roadmap.md`, `forge-app/docs/AI_SAFETY_RULES.md`.

**Interfaces – Produces:** `npm run invite -- add "tester 1"` (prints the code once), `-- list` (label, on or off, today's count, last 14 days), `-- off "tester 1"`, `-- on "tester 1"`; `--local` for the practice database.

- [ ] **Step 1: Write failing tests:** a label with quotes or a semicolon can't change the SQL; a repeated label is refused; `list` never prints a code or fingerprint.
- [ ] **Step 2: Implement**, running `wrangler d1 execute` with an argument list, never a shell string. Labels are limited to letters, digits, spaces and dashes, 40 at most.
- [ ] **Step 3: `check-no-keys.sh`** builds the release bundle with made-up keys in the old settings (`EXPO_PUBLIC_GEMINI_API_KEY=canary-key-123`) and fails if the canary or `AIza` followed by 30 or more key characters is found. Run it on the branch's base first. Expected: it fails there (proving it can catch a key) and passes here.
- [ ] **Step 4: README:** the owner's steps in plain words: sign in, database, billing and spend cap, key, codes, going live, switching a code off, deleting the old key. Commit `docs: running forge's server`.

### Task 6: Fresh review, then going live

- [ ] **Step 1:** One fresh reviewer for the whole branch; fix Critical and Important findings test-first in one pass.
- [ ] **Step 2: Stop and ask the owner** before creating anything on Cloudflare. They sign in, turn on billing with a cap, and run `npx wrangler secret put GEMINI_API_KEY` themselves.
- [ ] **Step 3:** With their yes: create the database, apply migrations with `--remote`, deploy, and make one test code.
- [ ] **Step 4: Check the real server** with made-up data: text, a photo, a 19 MB body within the free plan's computing time, a wrong code, a switched-off code, and logs off in the dashboard. If 19 MB doesn't fit, report it before choosing the $5 plan.
- [ ] **Step 5:** Remind the owner to delete the old key once the new app works.
