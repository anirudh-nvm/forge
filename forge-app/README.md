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
| `EXPO_PUBLIC_AI_PROVIDER` | `gemini` or `openai` |
| `EXPO_PUBLIC_GEMINI_API_KEY` | Gemini key |
| `EXPO_PUBLIC_OPENAI_API_KEY` | OpenAI key |
| `EXPO_PUBLIC_GEMINI_MODEL`, `EXPO_PUBLIC_OPENAI_MODEL` | Optional model overrides |
| `EXPO_PUBLIC_AI_DEV_PANEL` | Turns on the developer AI panel (long-press the greeting on Today) |

> **Warning:** Expo bundles `EXPO_PUBLIC_` values into the app, so anyone with a build can extract them. Use these keys for local development only, and don't distribute a build that contains them.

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
| `npm run eval:ci` | Same, failing below a 98% pass rate |

CI runs the tests, type-check, lint and `eval:ci` on every pull request.

## Where things live

| Folder | Contents |
|---|---|
| `src/screens`, `src/components` | UI |
| `src/brain` | Planning pipeline |
| `src/engine` | Core engines |
| `src/reflection`, `src/learning`, `src/adaptive` | Reflection, experiments and adaptation |
| `src/ai` | AI providers, prompts and services |
| `tests` | Vitest tests |
| `evaluation` | Planning evaluation cases and runner |
| `docs` | Spec, architecture and decision records |
