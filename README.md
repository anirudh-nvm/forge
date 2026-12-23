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

Scheduling, validation and trust scoring are designed to be deterministic code, not AI. AI helps interpret what you write and explain patterns back to you. The reasoning is in the [architecture document](forge-app/docs/ARCHITECTURE.md).

## Tech stack

React Native, Expo and TypeScript, with Vitest for tests. AI features use Gemini or OpenAI.

## Repository structure

```
├── forge-app/            # the Expo app
│   ├── src/              # screens, components and engines
│   ├── tests/            # Vitest tests
│   ├── evaluation/       # planning evaluation cases and runner
│   └── docs/             # product spec, architecture, decisions
├── docs/                 # early product and design notes
└── .github/workflows/    # CI: tests, type-check, lint, planning eval
```

## Get started

```bash
cd forge-app
npm install
cp .env.example .env.local
npm start
```

See the [app README](forge-app/README.md) for configuration and all commands.

## Read more

- [Manifesto](forge-app/docs/FORGE_MANIFESTO.md)
- [Product spec](forge-app/docs/PRODUCT_SPEC.md)
- [Architecture](forge-app/docs/ARCHITECTURE.md)
- [AI safety rules](forge-app/docs/AI_SAFETY_RULES.md)
- [Decision records](forge-app/docs/decisions)
