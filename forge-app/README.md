# Forge app

The Expo (React Native) app for [Forge](../README.md).

## Setup

CI runs on Node.js 24.

```bash
npm install
cp .env.example .env.local
npm start
```

To build and run the native app, use `npm run ios` or `npm run android`. These need Xcode or Android Studio.

## Configuration

Set these in `.env.local`, which is gitignored:

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_FORGE_SERVER_URL` | Where [Forge's server](../server/README.md) runs. Without it Forge still plans the day, but can't talk it through |
| `EXPO_PUBLIC_AI_DEV_PANEL` | Turns on the developer AI panel (long-press the greeting on Today) |

> **Warning:** Expo puts every `EXPO_PUBLIC_` value inside the app, where anyone can read it. Never put an AI key here: it belongs on the server. Run `npm run check:keys` before giving the app to anyone.

## On your own iPhone

Plug it in and run `npx expo run:ios --device --configuration Release`. A free Apple account is enough, but then the app stops opening after 7 days and has to be installed again.

Apple needs an ID nobody else uses: set `ios.bundleIdentifier` in `app.json`. Keep the same one every time. Forge under another ID is a second app, and starts empty.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Start the Expo dev server |
| `npm run ios` / `npm run android` | Build and run the native app |
| `npm run web` | Run in the browser |
| `npm test` | Run the tests |
| `npm run typecheck` | Type-check |
| `npm run lint` | Lint |
| `npm run eval` | Run the planning evaluation |
| `npm run eval:report` | Same, with details of each failure |
| `npm run eval:ci` | Same, failing if any case does |
| `npm run check:keys` | Build the app and search it for keys |

CI runs the tests, type-check, lint and `eval:ci` on every pull request.

## Where things live

| Folder | Contents |
|---|---|
| `src/screens`, `src/components` | What people see. `src/components/ui` has the few pieces every screen is made of |
| `src/constants` | How it looks: the colours and letters of the site and the reels |
| `src/brain` | From their words to a plan |
| `src/day` | The plan once it exists: changes, clashes, promises |
| `src/engine` | Opening and ending a day, sessions, reminders, their calendar |
| `src/ai`, `src/mentor` | Talking with Forge |
| `src/reflection`, `src/observation`, `src/learning`, `src/memory` | What Forge notices, tries and remembers |
| `tests` | Vitest tests, run on the app as the React Compiler builds it. `tests/app` uses the whole app on a pretend phone |
| `evaluation` | Real-sounding days and changes, and what Forge should make of them |
| `docs` | Spec, architecture and decision records |
