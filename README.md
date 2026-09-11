# Parakh

An educator-first assessment platform. Teachers build a test by hand or from
course material, then run it live (Kahoot/Menti-style) or as a paper
(JEE-style), for a verified class roster or anyone with a join code.

This is the **Phase 1 frontend**: a complete, interactive React app running
entirely on mock data, structured so a real backend and a future
React Native app can be added without touching domain logic. See
[DECISIONS.md](./DECISIONS.md) for in-flight decisions and known gaps.

## Structure

```
parakh/
├── packages/
│   ├── core/        # Domain schemas, scoring, state machines, mock transport — zero React, zero DOM
│   ├── tokens/       # Design tokens (colors, type, spacing, motion) as plain TS
│   └── ui-logic/     # React hooks over core (no DOM APIs, no CSS)
└── apps/
    └── web/          # The Vite app: routes, components, Tailwind
```

## Getting started

Requires Node 18.18+ and pnpm (`npm install -g pnpm` if you don't have it).

```bash
pnpm install
pnpm dev          # apps/web on http://localhost:5173
```

Other useful scripts:

```bash
pnpm -r typecheck   # typecheck every package
pnpm -r test        # run every package's test suite
pnpm --filter @parakh/core test:watch   # watch mode for domain/machine tests
```

## Trying it out

1. `pnpm dev`, then open the app and go to **Start building a test** to sign up (any details work).
2. The workspace is seeded with a sample Operating Systems / Data Structures course, a 62-student class roster, and a few finished/scheduled/draft tests.
3. Open an existing test, publish it as **live + class**, then **Open host console**.
4. In a second browser tab, visit `/join/<the code shown>` and join with a roll number from the CSE-D roster (any `21CSED0xx` from the seeded roster works — check the class roster page for exact ones).
5. Start the session from the host console and watch the question appear in the student tab.
