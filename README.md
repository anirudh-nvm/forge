# Forge

> Become someone you can trust.

[![CI](https://github.com/anirudh-nvm/forge/actions/workflows/ci.yml/badge.svg)](https://github.com/anirudh-nvm/forge/actions/workflows/ci.yml)

Forge is an adaptive accountability app that helps people keep the promises they make to themselves. You describe your day in your own words, Forge turns it into a realistic plan, and it learns from what actually happened.

**Status:** in development.

## How it works

1. **Plan:** plain-language input becomes a schedule with no overlaps and with fixed commitments protected.
2. **Act:** sessions and promises track what you do during the day.
3. **Reflect:** Forge looks for patterns in what happened and asks what got in the way.
4. **Adapt:** it proposes changes to future plans, and nothing changes without your approval.

Plans and trust come from ordinary code on the phone, not from AI. AI is for talking: it understands what you tell Forge, and what you show it. The reasoning is in the [architecture document](forge-app/docs/ARCHITECTURE.md).

## Tech stack

React Native, Expo and TypeScript, with Vitest for tests. Talking uses Gemini, through a small Cloudflare Worker that holds the key.

## Repository structure

```
├── forge-app/            # the Expo app
│   ├── src/              # screens, components and engines
│   ├── tests/            # Vitest tests
│   ├── evaluation/       # planning evaluation cases and runner
│   └── docs/             # product spec, architecture, decisions
├── server/               # holds the AI key and checks invite codes
├── docs/                 # early product and design notes
│   └── site/             # forgeforu.pages.dev
└── .github/workflows/    # CI: tests, type-check, lint, planning eval
```

## Get started

```bash
cd forge-app
npm install
cp .env.example .env.local
npm start
```

See the [app README](forge-app/README.md) for settings and all commands, and the [server README](server/README.md) for the part that talks to Gemini.

## Read more

- [Manifesto](forge-app/docs/FORGE_MANIFESTO.md)
- [Product spec](forge-app/docs/PRODUCT_SPEC.md)
- [Architecture](forge-app/docs/ARCHITECTURE.md)
- [AI safety rules](forge-app/docs/AI_SAFETY_RULES.md)
- [Decision records](forge-app/docs/decisions)
