# Forge's server

It holds the Gemini key so the app doesn't have to. The app sends an invite code; the server checks it, counts the request, and passes it to Gemini. It never reads, stores or logs what people say. It keeps a label like "tester 1", a fingerprint of the code, whether it is on, and how many requests it made each day.

Each code gets 300 requests a day (UTC), 60 of them photos, voice notes or videos.

## Going live, once

Run these in this folder, after `npm install`.

1. Make a free account at cloudflare.com, then sign in: `npx wrangler login`
2. In Google AI Studio, set up billing for the project, set a monthly spend cap, and leave automatic top-up off. Do this before anyone else uses Forge: on the free tier Google may use and read what people say.
3. Still in Google AI Studio, open Logs and turn logging off. In projects made since 26 October 2026 it's on by itself, and keeps everything people say for 55 days where you can read it. Leave the Contributor Tier off too.
4. Make the database: `npx wrangler d1 create forge-codes`. If it offers to change your settings file, answer no. Put the `database_id` it prints into `wrangler.jsonc`.
5. Make its tables: `npx wrangler d1 migrations apply forge-codes --remote`
6. Put it online: `npx wrangler deploy`. It prints the server's address.
7. Make a new Gemini key and give it to the server: `npx wrangler secret put GEMINI_API_KEY`. Paste the key when asked. Never put it in a file or a chat.
8. Put the server's address in `forge-app/.env.local` as `EXPO_PUBLIC_FORGE_SERVER_URL`, and build the app.
9. Try it: make yourself a code, and send Forge a message, a photo and a 30-second video. If it only gives simple offline replies, Gemini refused the key: check it and repeat step 7.
10. When all of that works, delete the old Gemini key.
11. Put `docs/site/privacy.html` online with the website. The app links to it, and it's only true once steps 2 and 3 are done.

## Invite codes

- Make one: `npm run invite -- add "tester 1"`. The code is shown once.
- See them: `npm run invite -- list`
- Switch one off or on: `npm run invite -- off "tester 1"`
- Delete one, with its counts, when someone asks: `npm run invite -- delete "tester 1"`

Testers must be 18 or over. Google's terms require it.

## Trying it on this computer

    npx wrangler d1 migrations apply forge-codes --local
    npx wrangler dev
    npm run invite -- add "me" --local

Put a key in `.dev.vars` as `GEMINI_API_KEY=...` for real answers. That file is never committed.

## Checking

- `npm test` and `npm run typecheck` here.
- `npm run check:keys` in `forge-app` builds the app and searches it for keys. Run it before giving the app to anyone.
