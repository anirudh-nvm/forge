# A key server with invite codes: design

Status: approved on 2026-12-22. Not built yet.

Items marked **(my call)** were not discussed with the owner. They are proposals to check while reading.

## Why

Forge's AI key is built into the app, so anyone with a copy can take it and spend the owner's money. It has to be out before the app goes to 5 to 10 testers.

Success: a tester installs Forge, types a code once, and talks to it as normal. The app contains no key. The owner can see how much each code is used and switch one off.

## Goals

1. No AI key in the app, in any build.
2. Each tester has a code that can be limited and switched off alone.
3. The server keeps nothing people say, show or type.
4. Spending has a ceiling.
5. Forge still works offline or without a code, as it does today.

## Non-goals

Accounts, sign-in, backup, payments, a web dashboard, proving that requests come from the real app, and App Store release.

## Approaches

| | Trade-off |
|---|---|
| **Small server with invite codes (chosen)** | Smallest thing that hides the key and controls each tester. Testers type a code. |
| Firebase AI Logic with App Check | No server to write, but more native setup and no simple way to switch off one person. |
| Backend with accounts | Also gives backup, but is much more work before knowing whether people come back. |

## What people see

After "let's begin":

    do you have an invite code?

    [ forge-7kqm-2xvd ]

    [ continue ]
    not now

- Wrong code: `i don't know that code. check it and try again.`
- No connection: `i can't check that right now. you can add it later.`
- "not now" goes on with the simple offline replies. **(my call)**
- Today's bottom row gets `invite code`, shown only while there is no working code. People who already set up Forge add theirs there. **(my call)**
- Code switched off: Forge says once per chat `your invite code has stopped working, so i'm keeping it simple for now.`
- Daily limit reached: once per chat `we've talked a lot today. i'll keep it simple until tomorrow.`
- "Reset forge" keeps the code. **(my call)**

## The server

One Cloudflare Worker in a new `server/` folder with its own packages. The app gets no new libraries.

| Request | Does |
|---|---|
| `GET /v1/code` | Says whether the code in the `x-forge-code` header works |
| `POST /v1/ask/fast`, `POST /v1/ask/main` | Checks the code, counts the request, passes the body to Gemini and passes the answer back |

- The server picks the Gemini model for `fast` and `main`, so models can change without a new app. It refuses every other address.
- The body is streamed straight through, never read into memory or parsed. This also keeps it inside the free plan's 10 ms of computing time per request.
- Cloudflare's own request logging is on by default for new Workers. It is turned **off** in the settings, and the code never logs.
- Our own errors are `401 bad_code`, `429 daily_limit`, `413 too_big`. Gemini's are passed on, except that Gemini refusing our key becomes `503 unavailable`, so nobody is told their code is bad. The app must tell our `daily_limit` from Gemini being busy, and not retry it.

### Codes

- Like `forge-7kqm-2xvd`: eight random letters and digits, leaving out ones that look alike. Capitals, spaces and missing dashes are forgiven.
- Stored in Cloudflare's D1 database: a fingerprint of the code (not the code), a label such as "tester 1", whether it is on, and a count per day. Nothing else.
- Made, listed and switched off with one command on the owner's Mac. The code is shown once, when made.
- One code may be used on more than one phone; the limit is shared. **(my call)**

### Limits **(my call)**

- 300 requests a day per code, of which 60 may be large (over 200 KB: photos, voice, video). One message can take up to three requests when Gemini is busy. Days start at midnight UTC.
- Nothing over 25 MB. The app already stops at 14 MB of media, about 19 MB once encoded.
- Requests without a stated size are refused.
- The count goes up before Gemini is asked, in one database step, so many requests at once can't slip past.
- The final ceiling is a monthly spend cap on the Gemini project, set by the owner. Google calls this cap experimental and says it can overshoot, so prepaid credit without automatic top-up sits behind it.

## The app

- `GeminiProvider` sends to our server with the code instead of to Google with a key. Prompts, fallbacks, timeouts and safety checks don't change.
- "Is the AI available" now means "is there a code". It is read when needed, so a new code works without a restart.
- Every key setting is removed, including OpenAI's, along with `OpenAIProvider` and `mentor/ReflectionEngine.ts`, which can call OpenAI directly. No screen uses either one. Development uses the server with its own code. **(my call)**
- The code is kept in the phone's normal app storage. It isn't a password and can be switched off.
- The start-up "hi" request to Gemini becomes a free `GET /v1/code`, which also notices a code that was switched off.
- The server's address is a public setting, not a secret.

## Privacy

- The path is phone, our server, Google's Gemini. The notices in the app stay true. "What forge knows" adds `they pass through forge's server, which keeps nothing.`
- Billing must be on before anyone else joins. On the free tier Google's terms allow using content to improve products and let human reviewers read it. On the paid tier they don't use it to improve products, but keep it for a limited time to check for abuse.
- **Testers must be 18 or over.** Google's terms require it, and bar apps aimed at under-18s.
- The terms also contain the words "not for consumer use". The owner should read that section before a public launch.

## What the owner does

1. Create a free Cloudflare account and sign in from the Terminal.
2. Turn on billing for Gemini (usually at least $5 up front) and set a monthly spend cap. $20 is suggested.
3. Make a new Gemini key and give it to the server with one command. Claude never sees it.
4. Say yes before the server goes live.
5. After the new app works, delete the old key.

## Checks

- Server tests: wrong, missing and switched-off codes; both limits, including many requests at once; size limits; models it won't allow; Gemini's key refusal; nothing logged; the key and code never in an answer.
- App tests: new, wrong and later switched-off codes; daily limit against busy Gemini; offline; a person in danger still gets care when the code is off.
- A finished release build is searched for keys. This must find none.
- After going live: text, a photo and a 19 MB request through the real server, within the free plan's computing time.
- GitHub's checks run the server tests too.

## Left to the builder

File layout, exact wording of the owner's commands, the test tools, and how the model names are configured.
