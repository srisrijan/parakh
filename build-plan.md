# Parakh — Phase-by-Phase Build Plan

> **Status:** Foundation in progress (schema live, Graphite design tokens locked — not yet in code)
> **Owner:** Srijan · B.Tech CSE, Graphic Era Hill University, Dehradun
> **Database:** Supabase project `dvlobhsgwsyuumndhpwo` (`ap-northeast-1`) — 12 migrations applied, 52 tables, RLS everywhere
> **Last revised:** October 2026 (design system changed from Invigilator paper-and-ink to Graphite day/night; display face changed to Fraunces)

---

## 0. How to read this document

Each phase below is written as a **contract**, not a wishlist. Every phase has:

| Section | What it means |
|---|---|
| **Goal** | One sentence. If you can't demo this, the phase isn't done. |
| **Prerequisites** | What must be green before starting. Do not start early. |
| **Schema surface** | Exact tables, RPCs and views this phase touches. Nothing outside this list should be queried. |
| **Work breakdown** | Numbered tasks with target file paths. Ordered by dependency, not importance. |
| **Decisions to lock** | Forks in the road. Resolve *before* writing code, record the answer in `PARAKH_AI_CONTEXT.md`. |
| **Gotchas** | Things already known to bite. Read these before debugging. |
| **Acceptance checklist** | Binary. Every box ticked = phase complete. |
| **Rough size** | Effort estimate in focused working days, assuming solo work. |

A phase is **not** complete because the code exists. It is complete when the acceptance checklist passes on a clean database with a fresh browser profile.

---

## 1. Project identity & scope boundary

**Parakh** (परख — *to assess, to appraise*) is an **educator-first assessment and exam delivery platform**.

Three pillars:

1. **Grounded AI question generation** — a teacher uploads their own material; the RAG pipeline generates questions traceable back to the exact chunk they came from.
2. **Moodle-grade exam delivery** — server-authoritative timers, question palette, frozen shuffle, autosave, proctoring signals, auto-grading.
3. **Offline BLE mesh** — exams run in halls with no internet; answers reconcile afterwards.

### What Parakh is *not*

This is scope discipline, and it matters more than any feature below.

- ❌ Not a LeetCode clone. The `coding_problems` tables exist; the online judge is **out of scope until every other phase ships**.
- ❌ Not an interview-prep product for individual candidates. The earlier `CodeAssess Pro` framing — target-company question curation, behavioural prep, aptitude modules — is **deprecated**. Ignore it in `final.md`.
- ❌ Not a student social product. No feeds, no friends, no streaks beyond live-quiz scoring.
- ❌ Not multi-tenant SaaS at v1. `institutions` exists in the schema; institution-level admin UI is deferred.

**The primary user is a teacher who wants to stop writing question papers by hand.** Every design argument resolves in favour of that person.

### Naming history (settled)

`Nikash` → `CodeAssess Pro` → **`Parakh`**. The SQL file headers still say *Nikash*. Leave them — rewriting migration headers on a live database buys nothing and risks a diff against the applied state. New code says Parakh.

---

## 2. Architecture at a glance

```
┌──────────────────────────────────────────────────────────────────┐
│                         Client surfaces                          │
│  Next.js web app (App Router)        React Native app (Phase 6)  │
│  teacher console · exam runner        exam runner · BLE radio     │
└───────────────┬──────────────────────────────┬───────────────────┘
                │ PostgREST + RPC              │ BLE mesh (local)
                │ (RLS-enforced, user JWT)     │
                ▼                              ▼
┌──────────────────────────────┐   ┌───────────────────────────────┐
│      Supabase Postgres       │   │   Hall-local exam server      │
│  52 tables · RLS · pgvector  │   │   (Rust, offline, Phase 6)    │
│  SECURITY DEFINER RPCs       │   │   owns its own local store    │
└───────┬──────────────┬───────┘   └──────────────┬────────────────┘
        │              │                          │ post-exam upload
        │ service role │ service role             ▼
        ▼              ▼              ┌───────────────────────────┐
┌───────────────┐  ┌──────────────┐  │  mesh batch importer      │
│ NestJS core   │  │ FastAPI RAG  │  │  (NestJS, service role)   │
│ service       │──│ service      │  │  ingest_mesh_packet()     │
│ orchestration │  │ ingest + gen │  └───────────────────────────┘
└───────┬───────┘  └──────┬───────┘
        │  Redis Streams  │
        └─────────────────┘
```

### The two-service split (locked)

- **NestJS core service** — anything needing the `service_role` key, plus orchestration: publishing to Redis Streams, calling `grade_attempt()`, mesh batch import, signed-token minting for the RAG service, webhooks.
- **FastAPI RAG service** — document extraction, chunking, embedding, retrieval, LLM generation with Pydantic-validated structured output.

They **share the Postgres database but never share ORM models or business logic**. The contract between them is REST (+ Redis Streams for async work), documented in Appendix A.

Auth between services is **pass-through signed tokens**, not a re-implementation of Supabase auth inside FastAPI. NestJS mints a short-lived HS256 token carrying `{sub, role, institution_id, scope}`; FastAPI verifies the signature and trusts the claims.

### 🔴 Decision D-01 — does the web app talk to Supabase directly, or through NestJS?

This is the single most consequential unresolved decision in the project. Resolve it in Phase 0, not Phase 2.

**Recommendation: RPC-first, direct-to-Supabase for the web app. NestJS handles only what requires the service role.**

Rationale:

- The schema was *designed* for this. `db.md` §1 and §2 exist precisely because PostgREST exposes tables to the browser: answer keys were split into a separate table and students were denied all access to `questions` **structurally**, not by trusting a backend to filter. Routing everything through NestJS would make that design redundant while keeping its complexity.
- `start_attempt`, `get_attempt_paper`, `save_response`, `submit_attempt` are `SECURITY DEFINER` and already grant `EXECUTE` to `authenticated`. They *are* the API. Wrapping them in NestJS controllers adds a hop, a serialization layer and a second place for bugs — with no added safety, because the RPCs re-check ownership internally.
- Realtime (live quiz, leaderboard, proctor warnings) requires a direct Supabase channel anyway. A NestJS proxy for writes plus a direct socket for reads is the worst of both.
- Supabase Storage signed URLs for material upload are also direct-to-client.

Where NestJS **is** required:

| Concern | Why service role |
|---|---|
| `grade_attempt()` | `EXECUTE` revoked from `authenticated` |
| `ingest_mesh_packet()` | `EXECUTE` revoked from `authenticated` |
| Redis Stream publish on material upload | Queue credentials never reach the browser |
| Signed-token minting for FastAPI | Signing key never reaches the browser |
| Code judge dispatch (deferred) | Sandbox orchestration |
| Scheduled auto-submit sweeper | Runs without a user session |
| Institution admin / bulk enrolment | Bypasses per-row RLS deliberately |

If you disagree with D-01, that is a legitimate position — but write the counter-argument down before implementing it, because reversing this in Phase 3 is expensive.

---

## 3. Repository layout

Monorepo from day one. Not because the project needs it today, but because Phase 6 adds React Native and retrofitting a monorepo around a shipped app is miserable.

```
parakh/
├── apps/
│   ├── web/                  # Next.js 15 App Router — teacher console + exam runner
│   ├── core/                 # NestJS service-role service
│   ├── rag/                  # FastAPI RAG service (Python 3.12, uv)
│   └── mobile/               # React Native (Phase 6 — empty until then)
├── packages/
│   ├── core/                 # ⚠️ ZERO browser globals. Pure TS.
│   │   ├── domain/           #    scoring rules, palette state machine, timer math
│   │   ├── contracts/        #    zod schemas shared web ↔ core ↔ rag
│   │   └── types/            #    generated Supabase types re-exported
│   ├── ui/                   # shadcn-style primitives on the Graphite tokens
│   └── config/               # eslint, tsconfig, tailwind preset
├── supabase/
│   ├── migrations/           # 0001–0012 (applied) + everything after
│   └── seed.sql              # demo institution, course, teacher, 40 students
├── docs/
│   ├── PARAKH_AI_CONTEXT.md  # handoff doc for new AI sessions
│   ├── PARAKH_BUILD_PLAN.md  # this file
│   └── adr/                  # one file per locked decision
└── turbo.json
```

**The `packages/core` rule is absolute:** no `window`, no `document`, no `localStorage`, no `next/*`, no `react-native`. If a function touches a platform API it lives in the app, and `packages/core` exposes an interface the app implements. This is what makes Phase 6 possible. Enforce it with an ESLint `no-restricted-globals` rule in CI, not with discipline.

---

## 4. Environments, secrets, tooling

### Environments

| Env | Database | Purpose |
|---|---|---|
| `local` | Supabase CLI (Docker) | Day-to-day development. Migrations tested here first, always. |
| `staging` | Branch of the live project | Demo rehearsal, load tests, mesh reconciliation drills |
| `production` | `dvlobhsgwsyuumndhpwo` | The one you show the evaluator |

**Rule:** no migration is applied to production that has not run clean against a freshly-reset local database. `apply_migration` is atomic — a failed statement rolls the whole file back and you must resubmit the *entire corrected file*, not the fixed fragment. You have already hit this twice.

### Secrets matrix

| Variable | web | core | rag | Notes |
|---|:-:|:-:|:-:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | ✅ | ✅ | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | — | — | Public, RLS-bound |
| `SUPABASE_SERVICE_ROLE_KEY` | ❌ **never** | ✅ | ✅ | Bypasses all RLS |
| `REDIS_URL` | ❌ | ✅ | ✅ | Streams |
| `LLM_API_KEY` | ❌ | ❌ | ✅ | Only the RAG service calls the model |
| `EMBEDDING_MODEL` | — | — | ✅ | Must stay dimension-1536 |
| `INTER_SERVICE_SIGNING_KEY` | ❌ | ✅ | ✅ | HS256, rotate quarterly |

A service-role key in a `NEXT_PUBLIC_` variable is a total compromise of every exam on the platform. Add a CI grep that fails the build if `SERVICE_ROLE` appears anywhere under `apps/web`.

### Toolchain

- Node 20 LTS, pnpm, Turborepo
- Python 3.12, `uv` for the RAG service
- Supabase CLI for migrations and type generation
- Playwright for E2E, Vitest for unit, pytest for RAG
- Docker Compose for local Redis + Supabase

---

## 5. Cross-cutting conventions

These apply in every phase. Violations are bugs even if the feature works.

### 5.1 RPC-first for anything an exam depends on

Attempt lifecycle goes through the five RPCs. Never `insert into responses` from a client. Never compute a deadline client-side. The client's job is to render what the server said and count down from `server_now`.

### 5.2 Error taxonomy

The RPCs raise bare string exceptions. Map them once, centrally, in `packages/core/domain/errors.ts`:

| Postgres exception | HTTP-ish meaning | User-facing copy |
|---|---|---|
| `AUTH_REQUIRED` | 401 | "Please sign in again." |
| `FORBIDDEN` | 403 | "You don't have access to this." |
| `NOT_TEST_OWNER` | 403 | "Only the test's author can preview it." |
| `TEST_NOT_FOUND` | 404 | "This test no longer exists." |
| `ATTEMPT_NOT_FOUND` | 404 | "We couldn't find your attempt." |
| `ATTEMPT_NOT_ACTIVE` | 409 | "This attempt has already been submitted." |
| `DEADLINE_PASSED` | 409 | "Time's up — your answers up to the deadline were saved." |

`DEADLINE_PASSED` must **never** be shown as a generic error toast. It is the single most frightening thing a student can see mid-exam. It gets its own full-screen, calm, non-red treatment.

### 5.3 The exam surface is a different product

Anything under `[data-surface="exam"]` obeys stricter rules than the rest of the app:

- **Zero motion.** Already enforced in `globals.css` via a descendant selector. No Framer Motion inside the runner, no skeleton shimmer, no toast slide-ins.
- **No red except genuine destructive actions.** This is why `--primary` is neutral graphite (near-black by day, near-white by night) and red exists only as `--destructive`. A "wrong answer" indicator that uses the brand colour teaches students that the brand means failure.
- **No layout shift after first paint.** Reserve space for the timer, palette and question body before data arrives.
- **Day/night follows the student's choice, but never changes mid-exam on its own.** The theme toggle lives in the app header and on the pre-flight screen, not inside the runner. A theme switch repaints colours only — no transition, no reflow.
- **Every network failure is recoverable and says so.** "Saving…" / "Saved 3s ago" / "Offline — your answers are stored on this device."

### 5.4 Typography

- **Fraunces** (variable, `SOFT` axis at 100, `opsz` auto) — display and headings only. The soft axis rounds the serifs and terminals, which is what makes it read smooth rather than sharp. Weight 400 for large display sizes, 500 for small headings; never above 600. Never in the exam runner body.
- **IBM Plex Sans** — all body copy, all UI.
- **IBM Plex Mono** — timers, room codes, question numbers, seat/device IDs, code editor. Plex Sans and Mono share a skeleton, so mixing them reads as one system rather than two fonts.

Inter and Space Grotesk are explicitly excluded. Do not reintroduce them via a component library default. *(Instrument Serif was the original display face; it was replaced in October 2026 because its sharp, high-contrast strokes felt too severe.)*

### 5.5 State management split

- **TanStack Query** — anything that lives on the server. Treat it as a messenger to the database: it fetches, caches, refetches, and knows when data is stale. Every Supabase read goes through it.
- **Zustand** — anything that lives only in this browser tab. Treat it as a shared notebook between components: current question index, palette open/closed, unsaved local answer buffer, clock-skew offset.

The rule of thumb: **if refreshing the page should lose it, it's Zustand. If refreshing should keep it, it's TanStack Query.**

### 5.6 Next.js file delivery constraint

Server components, route handlers, middleware and anything importing `@supabase/ssr` or `next/font/google` must be delivered as **inline code in chat**, not as preview artifacts — the artifact previewer cannot execute those imports. Plain TypeScript modules, SQL and CSS can ship as artifacts normally.

### 5.7 Design tokens — Graphite (day and night)

Neutral greys, no hue bias, and a primary that is simply the strongest ink of the current mode. Every pair below was checked against WCAG 2.2: body text ≥ 15:1, secondary text ≥ 6:1, both button types ≥ 5.6:1, input outlines ≥ 3:1. Red appears only as `--destructive`. *(Derived from the MoonCalendar community theme on 21st.dev, with its fonts dropped and its destructive red darkened to pass contrast.)*

The theme is switched with `next-themes` (`attribute="data-theme"`, `defaultTheme="system"`, `disableTransitionOnChange`). The media-query block keeps night mode working before hydration and with JavaScript off.

```css
@import 'tailwindcss';
@source '../../../packages/ui/src';
@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);

  --font-display: var(--font-fraunces), Georgia, 'Times New Roman', serif;
  --font-sans: var(--font-plex-sans), system-ui, sans-serif;
  --font-mono: var(--font-plex-mono), ui-monospace, monospace;
}

/* Graphite — day */
:root {
  color-scheme: light;
  --background: oklch(0.99 0 0);          /* #fcfcfc */
  --foreground: oklch(0.17 0 0);          /* #0f0f0f  18.6:1 */
  --card: oklch(1 0 0);                   /* #ffffff */
  --card-foreground: var(--foreground);
  --muted: oklch(0.965 0 0);              /* #f3f3f3 */
  --muted-foreground: oklch(0.47 0 0);    /* #5b5b5b  6.6:1 */
  --border: oklch(0.905 0 0);             /* #dfdfdf  hairlines */
  --input: oklch(0.64 0 0);               /* #8c8c8c  3.4:1 field outline */
  --ring: oklch(0.17 0 0);
  --primary: oklch(0.17 0 0);
  --primary-foreground: oklch(0.99 0 0);  /* 18.6:1 */
  --secondary: var(--muted);
  --secondary-foreground: var(--foreground);
  --accent: oklch(0.945 0 0);
  --accent-foreground: var(--foreground);
  --destructive: oklch(0.53 0.2 25);      /* #c51d28  5.7:1 */
  --destructive-foreground: oklch(0.99 0 0);
}

/* Graphite — night: explicit toggle */
:root[data-theme='dark'] {
  color-scheme: dark;
  --background: oklch(0.165 0 0);        /* #0e0e0e */
  --foreground: oklch(0.94 0 0);         /* #ebebeb  16.2:1 */
  --card: oklch(0.195 0 0);              /* #151515 */
  --card-foreground: var(--foreground);
  --muted: oklch(0.235 0 0);             /* #1e1e1e */
  --muted-foreground: oklch(0.72 0 0);   /* #a4a4a4  7.8:1 */
  --border: oklch(0.30 0 0);             /* #2e2e2e  hairlines */
  --input: oklch(0.52 0 0);              /* 3:1+ field outline on card */
  --ring: oklch(0.94 0 0);
  --primary: oklch(0.94 0 0);
  --primary-foreground: oklch(0.165 0 0); /* 16.2:1 */
  --secondary: var(--muted);
  --secondary-foreground: var(--foreground);
  --accent: oklch(0.27 0 0);
  --accent-foreground: var(--foreground);
  --destructive: oklch(0.68 0.18 24);    /* #f3625f  6.2:1, dark text on it */
  --destructive-foreground: oklch(0.165 0 0);
}

/* Graphite — night: system preference, before hydration or without JS */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    color-scheme: dark;
    --background: oklch(0.165 0 0);        /* #0e0e0e */
    --foreground: oklch(0.94 0 0);         /* #ebebeb  16.2:1 */
    --card: oklch(0.195 0 0);              /* #151515 */
    --card-foreground: var(--foreground);
    --muted: oklch(0.235 0 0);             /* #1e1e1e */
    --muted-foreground: oklch(0.72 0 0);   /* #a4a4a4  7.8:1 */
    --border: oklch(0.30 0 0);             /* #2e2e2e  hairlines */
    --input: oklch(0.52 0 0);              /* 3:1+ field outline on card */
    --ring: oklch(0.94 0 0);
    --primary: oklch(0.94 0 0);
    --primary-foreground: oklch(0.165 0 0); /* 16.2:1 */
    --secondary: var(--muted);
    --secondary-foreground: var(--foreground);
    --accent: oklch(0.27 0 0);
    --accent-foreground: var(--foreground);
    --destructive: oklch(0.68 0.18 24);    /* #f3625f  6.2:1, dark text on it */
    --destructive-foreground: oklch(0.165 0 0);
  }
}

@layer base {
  * { border-color: var(--border); }
  body {
    background: var(--background);
    color: var(--foreground);
    font-family: var(--font-sans);
    font-feature-settings: 'kern', 'liga';
  }
}

/* Exam surface: zero motion, no exceptions (§5.3). */
[data-surface='exam'],
[data-surface='exam'] *,
[data-surface='exam'] *::before,
[data-surface='exam'] *::after {
  animation: none !important;
  transition: none !important;
  scroll-behavior: auto !important;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
```

> The night values appear twice on purpose: CSS cannot share one declaration block between a media query and an attribute selector. Change both together.

Fonts in `app/layout.tsx`:

```tsx
import { Fraunces, IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';

const display = Fraunces({ subsets: ['latin'], axes: ['SOFT', 'opsz'], variable: '--font-fraunces', display: 'swap' });
const sans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-plex-sans', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex-mono', display: 'swap' });
```

Headings set `font-variation-settings: 'SOFT' 100` (put it on a `.font-display` utility, not on each heading). `viewport.themeColor` takes two entries: `#fcfcfc` for `(prefers-color-scheme: light)` and `#0e0e0e` for `(prefers-color-scheme: dark)`. `<html>` needs `suppressHydrationWarning` because `next-themes` sets `data-theme` before React hydrates.


---

# Phase 0 — Foundation

**Goal:** A signed-in teacher lands on `/teacher`, a signed-in student lands on `/student`, and both see a shell rendered entirely from the Graphite design tokens, in both day and night mode. No feature works yet. Everything else in this plan stands on this.

**Rough size:** 4–6 days
**Status:** ~15% complete (schema applied; design tokens specified in §5.7 but no code yet — the repo has not been created)

### Prerequisites

- ✅ 12 migrations applied to `dvlobhsgwsyuumndhpwo`
- ✅ Graphite token block specified (§5.7: OKLCH, day + night, WCAG ratios computed, exam zero-motion selector)
- ⬜ `styles/globals.css` written from §5.7
- ⬜ `app/layout.tsx` with the three-font stack (Fraunces · Plex Sans · Plex Mono) and `next-themes` provider

### Schema surface

`profiles` · `institutions` · `courses` · `class_sections` · `enrollments` · `course_teachers`
RPCs: `current_role_of()` · `is_teacher()` · `is_admin()` · `my_institution()` · trigger `handle_new_user()` · trigger `guard_role_change()`

### Work breakdown

**0.1 — Monorepo skeleton**
Turborepo + pnpm workspaces. `apps/web`, `packages/core`, `packages/ui`, `packages/config`. Add the `no-restricted-globals` ESLint rule to `packages/core` immediately, before any code is in it — retrofitting it later means fixing violations instead of preventing them.

**0.2 — Generate TypeScript types from the live schema**

```bash
supabase gen types typescript \
  --project-id dvlobhsgwsyuumndhpwo \
  --schema public \
  > packages/core/types/database.types.ts
```

Wire this into `package.json` as `db:types` and run it after **every** migration. A stale types file that still compiles is worse than no types file, because it lies with confidence.

Re-export narrowed aliases so application code never imports the raw generated shape:

```ts
// packages/core/types/index.ts
import type { Database } from './database.types';

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
export type Enums<T extends keyof Database['public']['Enums']> =
  Database['public']['Enums'][T];

export type Profile   = Tables<'profiles'>;
export type Test      = Tables<'tests'>;
export type Attempt   = Tables<'attempts'>;
export type UserRole  = Enums<'user_role'>;       // 'student' | 'teacher' | 'admin'
export type PaletteState = Enums<'palette_state'>;
```

**0.3 — Supabase client factories**
Three distinct clients, three distinct files, never mixed:

| File | Runtime | Key |
|---|---|---|
| `lib/supabase/client.ts` | Browser | anon |
| `lib/supabase/server.ts` | RSC / route handlers | anon + cookie session |
| `lib/supabase/admin.ts` | **NestJS only** | service role |

`admin.ts` must not exist under `apps/web`. If it ever does, the CI grep from §4 fails the build.

**0.4 — Middleware + session refresh**
`middleware.ts` using `@supabase/ssr` to refresh the session cookie on every request. Matcher excludes `/_next`, static assets, and the marketing routes.

**0.5 — Auth pages**
`/login`, `/signup`, `/forgot-password`, `/auth/callback`. Email + password first; OAuth deferred.

Signup must collect the intended role. `handle_new_user()` creates the `profiles` row from `auth.users` metadata — pass `role` in `options.data` at signup. `guard_role_change()` prevents a user escalating their own role afterwards, so getting this right at signup matters.

**0.6 — Role-based redirect**
A single `getSessionProfile()` server helper returning `{ user, profile }`. Route groups:

```
app/
├── (marketing)/          # public — Phase 5
├── (auth)/               # login, signup
├── (teacher)/teacher/    # guard: profile.role in ('teacher','admin')
├── (student)/student/    # guard: profile.role === 'student'
└── (exam)/exam/          # data-surface="exam", own minimal layout
```

The exam route group gets its **own root layout** — no nav, no sidebar, no toasts, `data-surface="exam"` on the wrapper. Fighting a shared chrome layout inside the runner later is a guaranteed source of layout-shift bugs.

**0.7 — UI primitives**
Button, Input, Select, Dialog, Sheet, Table, Badge, Toast, Card, Tabs, EmptyState — built on the Graphite tokens. Do not install a component library and re-theme it; the token block already defines the system, and a library's defaults will smuggle Inter and motion back in.

**0.8 — App shell**
Teacher sidebar (Library · Question Bank · Tests · Live · Results · Settings), student header, breadcrumbs, a real empty state for every list surface.

**0.9 — Seed script**
`supabase/seed.sql`: one institution, two courses, two sections, one teacher, 40 students with predictable emails (`student01@parakh.test`…), enrolments wired up. You will reset the database dozens of times. Hand-creating 40 students once is already too many times.

### Decisions to lock

- **D-01** (§2) — direct-to-Supabase vs NestJS proxy. **Lock this now.**
- **D-02** — self-signup or invite-only? Recommendation: self-signup for students, invite-only for teachers (a student who signs up as a teacher can author and publish tests to your institution).
- **D-03** — does a student need an `enrollments` row to take any test, or does `access_scope = 'link'` bypass that? The schema supports both via `can_take_test()`; the UI must not imply otherwise.

### Gotchas

- `handle_new_user()` is a trigger on `auth.users`. If signup metadata is missing `role`, you get a profile with a default role and a confusing redirect loop. Validate metadata in the signup form, not after.
- Row-level security means a query returning zero rows and a query the user isn't allowed to make look **identical** from the client. Build a dev-only RLS debug panel now; it saves hours in Phases 1–2.

### Acceptance checklist

- [ ] `pnpm db:types` regenerates cleanly and the repo type-checks
- [ ] Fresh signup as student → redirected to `/student`
- [ ] Fresh signup as teacher → redirected to `/teacher`
- [ ] A student manually navigating to `/teacher` is bounced, server-side
- [ ] Session survives a hard refresh and a browser restart
- [ ] Zero `SERVICE_ROLE` references under `apps/web` (CI-enforced)
- [ ] `packages/core` imports nothing platform-specific (CI-enforced)
- [ ] Seed script produces a working teacher + 40 enrolled students
- [ ] Lighthouse accessibility ≥ 95 on `/login`
- [ ] Day and night mode both render from tokens only — no hard-coded colours (grep for `#` and `oklch(` outside `globals.css`)
- [ ] Theme follows the OS on first visit; the toggle overrides it and survives a reload, with no flash of the wrong theme
- [ ] No Instrument Serif, Inter or Space Grotesk anywhere in the built CSS

---

# Phase 1 — Teacher Core

**Goal:** A teacher can organise a folder tree, upload material, build a question bank by hand, assemble a test from it, and publish it. No AI, no student-facing delivery yet.

**Rough size:** 10–14 days

### Prerequisites

Phase 0 acceptance checklist fully green.

### Schema surface

`folders` · `materials` · `questions` · `question_options` · `question_keys` · `question_imports` · `question_import_errors` · `tests` · `test_sections` · `test_questions` · `test_audiences` · `test_accommodations` · `proctoring_profiles`
RPCs: `owns_test()` · `can_edit_course()` · trigger `folders_prevent_cycle()` · trigger `recalc_test_total_marks()`
Storage: bucket `materials`, bucket `question-media`

### Work breakdown

**1.1 — Folder tree**
Nested folders scoped to `owner_id`. Create, rename, move, delete. Drag-to-move.

`folders_prevent_cycle()` already blocks making a folder its own ancestor — surface that rejection as an inline message on the drop target, not a toast that appears after the tree has visually re-rendered.

**1.2 — Material upload**
Direct browser → Supabase Storage using a signed upload URL. Path convention is **fixed by the storage RLS policy**:

```
materials/{auth.uid()}/{material_id}/{filename}
```

The policy checks `(storage.foldername(name))[1] = auth.uid()::text`. Deviate from this and uploads fail with a permission error that looks like a bad key. Generate the `material_id` client-side (UUID v4) so the path is known before the `materials` row exists, then insert the row with `storage_path` already populated.

Bucket limits: 50 MB, `pdf` / `docx` / `pptx` / `txt` / `md`. Enforce both limits client-side too — a rejected 200 MB upload after a four-minute progress bar is a terrible first impression.

Compute `checksum_sha256` in the browser (Web Crypto, streaming) to dedupe re-uploads of the same file.

Materials created here sit at `status = 'queued'` and stay there until Phase 3 builds the worker. That is correct and should be shown honestly: **"Uploaded · AI processing not yet enabled."** Do not fake a progress bar.

**1.3 — Question bank: list & filter**
Full-text search over stems (`pg_trgm` is installed), filters on `question_type`, `difficulty`, `bloom_level`, topic tags, `authoring_source`.

**1.4 — Question editor**
Nine question types, nine editors, one shell. `mcq_single` · `mcq_multi` · `true_false` · `fill_blank` · `numeric` · `short_answer` · `long_answer` · `match` · `coding`.

**The single most important rule in this phase:** correctness is written to `question_keys`, **never** to `question_options`. `question_options` has no `is_correct` column and adding one — even "temporarily, for convenience" — destroys the structural guarantee that no student can read an answer key. If a form needs correctness and options in one payload, write them in one transaction to two tables.

Ship v1 with the first five types. `match`, `long_answer` and `coding` can follow inside the phase; `coding` needs no judge yet, only storage of the problem and its test cases.

**1.5 — Question versioning**
`questions.version` / `root_question_id` / `is_latest` exist, but **the fork-on-edit rule is application logic, not a trigger** (`db.md` "Not included, deliberately"). Decide and implement:

> Editing a question that is referenced by any `test_questions` row belonging to a **published** test creates a new version row and leaves the published test pointing at the old one.

Put this in `packages/core/domain/questions.ts` so it is testable without a database, then call it from both the web app and any future import path.

**1.6 — Bulk import**
Aiken, GIFT and CSV (`import_format` enum). `question_imports` holds the job, `question_import_errors` holds per-line failures.

Make the error table the centrepiece of the UI: a teacher importing 200 questions with 6 malformed lines wants those 6 lines quoted back with line numbers and a fix hint — not "import failed."

**1.7 — Test builder**
Metadata, sections, question assembly, per-question marks, drag-to-reorder.

**1.8 — Scheduling & access**
`opens_at` / `closes_at` / `duration_seconds` / `late_entry_cutoff_sec` / `submit_grace_sec`, `max_attempts`, `access_scope` (`assigned` | `institution` | `link` | `public`), password (`extensions.crypt()` — never store plaintext, never send the hash to the client), `results_visibility`, `show_correct_answers`, `show_explanations`.

Build a **plain-English scheduling preview** panel:

> *Opens Mon 14 Oct, 10:00. Closes 11:30. Students get 60 minutes; entry closes 10:15. Late submissions accepted for 30 seconds past the deadline.*

Six interacting timing fields are exactly where a teacher will misconfigure an exam, and they'll only find out when 60 students can't get in.

**1.9 — Audiences & accommodations**
`test_audiences` assigns to sections or individuals. `test_accommodations` grants per-student extra time — consumed automatically by `effective_test_window()` in Phase 2, so nothing extra is needed at delivery time.

**1.10 — Proctoring profiles**
CRUD only. Which signals are recorded, warning thresholds, whether fullscreen exit forces submission. The runner consumes this in Phase 2.

**1.11 — Publish flow**
A pre-publish validation gate that hard-blocks on: zero questions · any question missing a `question_keys` row · `total_marks = 0` · `require_password` with no hash · `closes_at` in the past · no audience when `access_scope = 'assigned'`.

On publish: `status = 'published'`, stamp `published_at`.

### Decisions to lock

- **D-04** — the fork-on-edit rule above. Write it down exactly.
- **D-05** — can a published test be edited at all? Recommendation: only `closes_at`, `results_visibility`, and accommodations. Everything else requires unpublish, which is blocked once any attempt exists.
- **D-06** — are folders shared across co-teachers on a course, or strictly personal? Schema currently says personal (`owner_id`).

### Gotchas

- **`test_questions` unique on `(test_id, position)` is `DEFERRABLE INITIALLY DEFERRED`.** Drag-to-reorder **must** run inside a single transaction or it fails on the first swap. From the browser this means one RPC that takes the full ordered array and rewrites positions atomically — not N individual updates. Write that RPC in Phase 1; do not try to work around it with temporary negative positions.
- `recalc_test_total_marks()` is a trigger. Never write `tests.total_marks` yourself; read it after mutating `test_questions`.
- `LIKE` on an enum column needs an explicit `::text` cast — e.g. `ingest_status::text like 'rejected%'`. Postgres will not cast enums implicitly for pattern matching.

### Acceptance checklist

- [ ] Folder tree: create, rename, nest 4 deep, move, delete; cycle attempt rejected inline
- [ ] Upload a 30 MB PDF → row in `materials`, object at the correct storage path, status `queued`, honest "not yet processed" copy
- [ ] Upload attempt as a different user to another user's prefix → denied by storage RLS
- [ ] Author one question of each of the first five types; keys land in `question_keys`
- [ ] `select * from question_options` as a student returns **no** correctness information
- [ ] Import a 100-question Aiken file with 5 deliberate errors → 95 imported, 5 listed with line numbers
- [ ] Build a 20-question test across 2 sections; drag-reorder 10 times with no unique-constraint error
- [ ] `total_marks` updates automatically on every question add/remove
- [ ] Publish gate blocks each of the six invalid states with a specific message
- [ ] Scheduling preview sentence matches the configured fields in all edge cases

---

# Phase 2 — Delivery

**Goal:** A student opens a published test, sits it with a server-authoritative timer and a Moodle-style palette, submits, and sees a graded result. The teacher sees analytics. **This is the phase that makes Parakh demoable.**

**Rough size:** 14–18 days
**This is the most important phase in the project.** Delivery was deliberately sequenced before RAG so that a working product exists before any AI is involved. Do not reorder.

### Prerequisites

Phase 1 complete. At least one published test with 20 mixed questions and a seeded audience.

### Schema surface

`attempts` · `attempt_question_states` · `responses` · `response_events` · `attempt_sync_state` · `grades` · `manual_grading_queue` · `regrade_jobs` · `attempt_topic_scores` · `attempt_heartbeats` · `proctor_events` · `proctor_warnings` · `integrity_reports` · `test_participants`
RPCs: `start_attempt` · `get_attempt_paper` · `save_response` · `submit_attempt` · `grade_attempt` *(service role)* · `effective_test_window` · `can_take_test` · `normalize_answer` · `arrays_equal_unordered`
Views: `test_analytics` · `question_performance` · `student_progress` · `student_topic_mastery`
Realtime: `attempts`, `proctor_warnings`

### 2.1 — Understanding the attempt lifecycle

Read this before writing any runner code. The server owns everything that matters.

```
student clicks "Start"
        │
        ▼
start_attempt(p_test_id, p_password, p_device_id, p_preview)
        │  · checks auth, test exists, can_take_test()
        │  · verifies password against crypt() hash
        │  · effective_test_window() applies accommodations,
        │    clamps to closes_at, enforces late-entry cutoff
        │  · computes server_started_at + server_deadline_at
        │  · freezes question_order[] and option_order{}
        │  · enforces max_attempts
        ▼
    attempts row  ──────────────────────────────────┐
        │                                           │
        ▼                                           │
get_attempt_paper(attempt_id)                       │
        │  · SECURITY DEFINER — the ONLY read path  │
        │  · applies the frozen shuffle order       │
        │  · strips answer keys entirely            │
        │  · returns sample coding test cases only  │
        │  · returns server_now for skew correction │
        ▼                                           │
   render runner                                    │
        │                                           │
        ▼           (repeat, debounced)             │
save_response(attempt_id, test_question_id, …,      │
              p_client_seq, p_palette_state)        │
        │  · rejects if status ≠ in_progress        │
        │  · rejects past server_deadline_at        │
        │    + submit_grace_sec  → DEADLINE_PASSED  │
        │  · writes response_events (packet_id)     │
        │  · upserts responses iff client_seq newer │
        ▼                                           │
submit_attempt(attempt_id, p_auto)                  │
        │  · idempotent — re-submitting returns     │
        │    the existing row unchanged             │
        │  · calls grade_attempt() internally       │
        ▼                                           │
   graded attempt  ◄─────────────────────────────────┘
```

**Three consequences you must design around:**

1. **The client never computes a deadline.** It receives `server_deadline_at` and `server_now`, computes `skew = Date.now() - server_now` **once**, and counts down against corrected time. A student with a wrong system clock must not get extra time or lose time.
2. **`responses` is a projection of `response_events`.** Every write lands in the event log keyed by a globally unique `packet_id` and only updates `responses` when `client_seq` is newer. Duplicate delivery is a no-op, out-of-order arrival is safe, and replaying a batch twice cannot corrupt anything. Generate `client_seq` as a monotonic counter per attempt in the browser and persist it to `localStorage` so a refresh doesn't reset it to zero — a reset counter means every subsequent write is silently discarded as stale.
3. **The shuffle is frozen at start.** Refresh, network drop, device change — same order. Never shuffle client-side.

### 2.2 — Work breakdown

**2.2.1 — Student dashboard**
Upcoming / open / closed tests, past attempts and scores, driven by `can_take_test()` and `student_progress`.

**2.2.2 — Pre-flight screen**
Before `start_attempt` fires: title, duration, question count, total marks, attempts used/remaining, rules, password field if required, and — critically — a **browser readiness check** (fullscreen support, storage available, connection present). One clear primary action. No accidental starts: starting an attempt burns one of `max_attempts`.

**2.2.3 — The runner**

Layout:

```
┌────────────────────────────────────────────────────────────┐
│  Test title        Q 7 / 20         ⏱ 42:17      [Submit]  │  ← IBM Plex Mono timer
├──────────────────────────────────────┬─────────────────────┤
│                                      │  PALETTE            │
│  Question stem                       │  ① ② ③ ④ ⑤          │
│  (media, code blocks, LaTeX)         │  ⑥ ⑦ ⑧ ⑨ ⑩          │
│                                      │  ⑪ ⑫ ⑬ ⑭ ⑮          │
│  ○ Option A                          │                     │
│  ○ Option B                          │  ■ answered         │
│  ○ Option C                          │  □ not answered     │
│  ○ Option D                          │  ◧ marked           │
│                                      │  ▨ answered+marked  │
│  [Clear]  [Mark for review]          │  ░ not visited      │
│                                      │                     │
│  [← Previous]            [Next →]    │  Saved 3s ago       │
└──────────────────────────────────────┴─────────────────────┘
```

- Palette states come from the `palette_state` enum: `not_visited` · `not_answered` · `answered` · `marked` · `answered_and_marked`. Persist via `attempt_question_states`, passed through `save_response`'s `p_palette_state`.
- Respect `allow_free_navigation`, `show_palette`, `allow_mark_for_review`, `questions_per_page`.
- **Autosave:** debounce **on the client first** (800 ms after last keystroke, immediate on option select / navigation / mark), then `save_response`. Never save only at submission. If server-side buffering is added later, flush frequently — buffering an exam's answers until submit is the single highest-consequence failure mode in the product.
- **Timer:** render from corrected server time. At T−5:00 and T−1:00, change the timer's weight and add a non-modal notice. No red, no flashing, no sound.
- **Auto-submit:** at T−0 the client calls `submit_attempt(p_auto => true)`. **This is a convenience, not the guarantee.** A closed laptop calls nothing. The real guarantee is the sweeper in 2.2.6.
- **Offline handling:** queue writes in IndexedDB, show a persistent calm status strip, retry with backoff, flush on reconnect. Because writes carry `client_seq` and a `packet_id`, replaying the queue is safe by construction.
- **Mobile:** 40% of students will sit this on a phone. The palette becomes a bottom sheet. Touch targets ≥ 44 px. Test on a real mid-range Android, not a simulator.

**2.2.4 — Proctoring (honest scope)**

Record to `proctor_events` using the `proctor_event_type` enum: fullscreen enter/exit, tab blur/focus, visibility changes, copy/paste attempts, context menu, devtools suspicion, suspicious resize, heartbeat gaps, network loss/restore, warnings issued, forced submit.

Heartbeat every 15 s into `attempt_heartbeats`. Warnings into `proctor_warnings` (realtime-published, so the invigilator monitor is a subscription, not a poll).

**Frame the limits honestly in the UI and in your report.** A browser cannot see a second monitor, a phone under the desk, or a person in the room. What it can prove is *presence and focus* on the exam tab. Overclaiming here is the fastest way to lose credibility with an evaluator who knows the constraints.

Put the platform-specific bits behind a `ProctoringAdapter` interface in `packages/core`. Phase 6 needs a React Native implementation of the same interface.

**2.2.5 — Grading**

`grade_attempt()` runs inside `submit_attempt()`. It handles objective types via `normalize_answer()` (case/trim rules) and `arrays_equal_unordered()` (multi-select), applies negative marking when configured, and writes `grades`, `attempt_topic_scores`, and sets `grading_status`.

Anything needing a human lands in `manual_grading_queue`. Build:

- A grading workspace: one question across all students at once (grading vertically is faster and more consistent than grading one student's whole paper).
- Rubric-free scoring with a comment field for v1.
- `regrade_jobs` for after-the-fact key corrections — a teacher *will* discover a wrong key after publishing results, and re-marking 60 papers by hand is not an acceptable answer.

`grade_attempt()` has `EXECUTE` revoked from `authenticated`. Manual grade writes and regrades therefore go through NestJS with the service role.

**2.2.6 — The auto-submit sweeper**

A scheduled NestJS job, every 60 s:

```sql
select id from attempts
where status = 'in_progress'
  and server_deadline_at < now() - interval '2 minutes';
```

→ `submit_attempt(id, p_auto => true)` with the service role.

Two minutes of slack lets a genuinely-late client submit itself first. Without this job, a student who closes their laptop leaves an attempt `in_progress` forever and never gets graded.

**2.2.7 — Results**

Student view gated by `results_visibility` (`immediate` | `after_close` | `manual` | `never`) and `show_correct_answers` / `show_explanations`. Never fetch keys the student isn't entitled to and hide them in the client — the gate is server-side.

Teacher view from the four analytics views:

- `test_analytics` — participation, mean, median, distribution
- `question_performance` — per-item difficulty and discrimination (the genuinely useful one: it tells a teacher which question was badly written)
- `student_progress` — trend per student
- `student_topic_mastery` — the topic breakdown that feeds Phase 3's natural-language feedback

CSV export of the gradebook.

**2.2.8 — Teacher preview**

`start_attempt(p_preview => true)` requires `owns_test()`. Preview attempts are first-class: fully functional, and excluded from every analytics view and from the `attempts_test_idx` partial index. **A teacher walking their own paper must not move the class average.** Label the runner unmistakably in preview mode.

### Decisions to lock

- **D-07** — keep or drop `attempts_single_active`? The partial unique index allows one `in_progress` attempt per student per test. Keeping it means a student cannot hold two live attempts on two devices. **Recommendation: keep it.** Verify it matches your resume semantics before Phase 6, where a device swap mid-exam is plausible.
- **D-08** — `submit_grace_sec` default is 30 s. Confirm this is enough tolerance for a slow mobile network on the final save.
- **D-09** — does fullscreen exit force submission, or only warn? Recommendation: warn, escalate, never auto-submit on it. A forced submit from a false positive is unrecoverable and indefensible.

### Gotchas

- `save_response` raises `DEADLINE_PASSED`, not a silent failure. Handle it as a specific, calm, full-screen state.
- `submit_attempt` is idempotent by design — a double-click, a retry and a sweeper collision all return the same row. Do not add client-side submit locking that breaks retry.
- Realtime on `attempts` means the invigilator monitor updates without polling. Subscribe; don't poll.
- Preview attempts still write `response_events`. That's correct — just never count them.

### Acceptance checklist

- [ ] Start → answer 20 questions → submit → graded result, all under 5 s total server time
- [ ] Hard-refresh mid-exam: same shuffle order, same answers, same remaining time
- [ ] Set the OS clock 20 minutes fast → timer still correct
- [ ] Kill the network for 60 s mid-exam: answers queue locally, flush on reconnect, nothing lost
- [ ] Replay the offline queue twice → no duplicate or corrupted responses
- [ ] Submit 1 s after the deadline → accepted within grace; 60 s after → `DEADLINE_PASSED` with the calm screen
- [ ] Close the browser mid-attempt → sweeper auto-submits within 3 minutes
- [ ] Student with a 25% accommodation gets a deadline 25% later, with no UI change required
- [ ] Multi-select graded correctly regardless of selection order
- [ ] Negative marking arithmetic matches a hand-computed expectation
- [ ] Teacher preview does not appear in `test_analytics`
- [ ] 40 seeded students sit the same test concurrently with no errors *(script it with Playwright)*
- [ ] Runner is fully usable one-handed on a 360 px-wide Android viewport
- [ ] No motion anywhere inside `[data-surface="exam"]`
- [ ] Regrade after a key correction updates all affected grades

---

# Phase 3 — RAG Service

**Goal:** A teacher uploads a PDF, the system extracts → chunks → embeds it, and generates grounded questions that the teacher reviews, edits and accepts into the question bank — with every question traceable to the chunk it came from.

**Rough size:** 12–16 days

### Prerequisites

Phase 2 complete and demoable. **This ordering is deliberate and non-negotiable:** if the AI pipeline ships before delivery works, you have an impressive demo of a thing that can't run an exam.

### Schema surface

`materials` · `material_chunks` · `ingestion_jobs` · `generation_runs` · `questions` · `question_options` · `question_keys` · `ai_feedback`
RPC: `match_chunks(p_query_embedding, p_material_ids, p_match_count, p_min_similarity)`

### 3.1 — Service topology

```
 teacher uploads PDF (browser → Supabase Storage, direct)
        │
        ▼  insert materials row (status = 'queued')
 NestJS: XADD parakh:ingest {material_id}       ← Redis Stream
        │
        ▼
 FastAPI worker (consumer group)
   extract → chunk → embed → write material_chunks
   update materials.status at each stage
        │
        ▼  status = 'ready'
 teacher clicks "Generate questions"
        │
        ▼  synchronous HTTP (with progress), NOT a queue
 FastAPI /generate
   embed the query → match_chunks() → build prompt
   → LLM with Pydantic-validated structured output
   → write generation_runs + draft questions
        │
        ▼
 teacher review queue → accept / edit / regenerate / reject
```

**Why ingestion is async and generation is synchronous:** ingestion of a 200-page PDF takes minutes and the teacher should be able to walk away. Generation takes 10–40 seconds and the teacher is *sitting there waiting for it* — a queue adds latency and a polling UI for no benefit. Stream the response and show questions as they arrive.

*(This is a refinement of the earlier note that generation should be fully async. Async is right for batch generation across many materials; synchronous-with-streaming is right for the interactive path, which is the one that ships first.)*

### 3.2 — Work breakdown

**3.2.1 — FastAPI scaffold**
`apps/rag`, Python 3.12, `uv`. Endpoints: `/health`, `/ingest` (internal), `/generate`, `/explain`, `/feedback`. Structured logging with a correlation ID that matches the `generation_runs.id`.

**3.2.2 — Inter-service auth**
NestJS mints a short-lived HS256 token; FastAPI verifies and trusts `{sub, role, institution_id, scope}`. **Do not re-implement Supabase auth inside FastAPI.** The RAG service holds the service-role key for its own database writes and relies on the signed claim for *whose* material it is allowed to touch.

**3.2.3 — Extraction**
PDF (PyMuPDF — keep page numbers, they populate `chunk.page_from` / `page_to`), DOCX, PPTX, TXT/MD. Detect scanned PDFs and fail loudly rather than embedding 400 pages of whitespace: set `status = 'failed'`, `error_message = 'This PDF appears to be scanned images with no extractable text.'`

**3.2.4 — Chunking**
Structure-aware, not fixed-width. Respect headings; carry `section_heading` onto every chunk. Target ~800 tokens with ~15% overlap. Attach `page_from` / `page_to` — this is what makes a generated question auditable, and it is the difference between "the AI made this up" and "this came from page 34."

**3.2.5 — Embedding**
`material_chunks.embedding` is `vector(1536)` — matches `text-embedding-3-small` and `voyage-3-lite`.

> ⚠️ **pgvector cannot compare vectors of different dimensions.** Switching embedding models means altering the column and rebuilding the HNSW index over the entire corpus. **Decide the model before ingesting anything real.** Record it in `PARAKH_AI_CONTEXT.md`.

Batch embeddings, retry with backoff, update `ingestion_jobs.attempts` (max 3) and `worker_id`.

At a few hundred thousand chunks, `halfvec(1536)` halves storage and index size with negligible recall loss. Not now — note it as a scaling lever.

**3.2.6 — Hybrid retrieval**
`match_chunks()` is dense-only. The FTS index on `material_chunks.content` exists specifically so you can add keyword search and fuse the two.

**Do this, don't skip it.** Pure vector search underperforms badly on queries containing exact identifiers — section numbers, formula names, algorithm names, code symbols — which is most of what a teacher actually types. "Generate questions on Banker's Algorithm" is precisely the query dense retrieval handles worst.

Implement Reciprocal Rank Fusion over the two result sets. Consider adding a `match_chunks_hybrid()` RPC in a new migration once the fusion logic stabilises.

> 🔴 **The `<=>` gotcha.** Inside any function body with `set search_path = ''`, the cosine distance operator must be written `OPERATOR(extensions.<=>)`. Otherwise Postgres cannot resolve it and function creation fails. You have already hit this. Verify the extension's schema with:
> ```sql
> select e.extname, n.nspname from pg_extension e
> join pg_namespace n on n.oid = e.extnamespace where e.extname = 'vector';
> ```

**3.2.7 — Generation**

Pydantic models for every question type, matching the `question_type` enum exactly. The LLM returns validated structured JSON or the call fails — no regex parsing of prose, ever.

Each generated question must carry:
- `source_chunk_ids` → written to `generation_runs.retrieved_chunk_ids`
- `difficulty`, `bloom_level`, topic tags
- an explanation grounded in the retrieved text
- `authoring_source = 'ai_generated'`

Generation modes:
1. **From material** — "15 questions from OS_Unit2.pdf, mixed difficulty"
2. **By topic** — "15 questions on Binary Trees" retrieving across all the teacher's ready materials
3. **By syllabus** — units and topics with **balanced coverage**, not clustered on one concept

Record every run in `generation_runs`: `model`, `prompt_version`, `params`, `input_tokens`, `output_tokens`, `latency_ms`, `status`. When question quality drifts after a prompt change, this table is the only thing that will tell you what changed.

**3.2.8 — Grounding validation**

Before a question reaches the teacher, check that its answer is actually supported by the retrieved chunks. Cheap version: embed the stated answer and require similarity above a threshold against at least one source chunk. Flag failures as `needs_review` rather than dropping them.

This is what makes "grounded" a claim you can defend rather than a word in a README.

**3.2.9 — Review queue**

Side-by-side: generated question on the left, **the source chunk with its page number on the right.** Accept · Edit · Regenerate-this-one · Reject. Bulk accept. Nothing enters the question bank without passing through here.

This screen is the product. It is what a teacher will judge Parakh on. Give it more design attention than any other surface except the runner.

**3.2.10 — Explanations & feedback**
`/explain` for on-demand per-question explanations grounded in the same chunks. `/feedback` generates the natural-language performance summary from `attempt_topic_scores` and `student_topic_mastery`, stored in `ai_feedback`:

> *"You scored 72%. Process Management and CPU Scheduling were strong; Deadlocks and Memory Management need work — revise Unit 2, §4."*

**3.2.11 — Bring-your-own API key (teacher-supplied credentials)**

*Added September 2026. Requires a new migration — `0013_provider_credentials.sql`.*

A teacher supplies their own LLM API key; generation runs on their account, not yours. This solves the real problem behind D-13: you cannot fund inference for an unbounded number of teachers on a student project's budget.

**🔴 The split that makes this safe: platform-owned embeddings, teacher-owned generation.**

Do not let teachers supply an embedding key. `material_chunks.embedding` is `vector(1536)` and pgvector cannot compare vectors of different dimensions — if two teachers embed with different models, retrieval silently returns nonsense rather than failing. The corpus must be embedded uniformly, forever. Embedding is also the cheap half (fractions of a cent per document); generation is where the money goes. So the split is both technically necessary and economically correct.

**Storage — the part that must not be got wrong**

An API key is a bearer credential. Stored badly, a leak means every teacher's provider account is charged by whoever took it.

```sql
create table public.provider_credentials (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles(id) on delete cascade,
  provider       text not null check (provider in ('anthropic','openai','google')),
  key_ciphertext bytea not null,       -- pgcrypto, key lives in the RAG service env
  key_last_four  text not null,        -- the ONLY part ever sent to a browser
  label          text,
  status         text not null default 'unverified'
                   check (status in ('unverified','active','rejected','revoked')),
  last_verified_at timestamptz,
  last_error     text,
  created_at     timestamptz not null default now(),
  unique (owner_id, provider)
);
```

Four rules, all structural rather than by convention:

1. **Write-only from the browser.** The RLS policy grants `insert` and `delete` to the owner, and `select` on **no column containing ciphertext**. Expose a view `my_provider_credentials` returning `provider`, `key_last_four`, `status`, `last_verified_at` only. This is the same lesson as `question_keys` in Phase 1: if the column is readable, it is readable — "the frontend won't request it" is not a control.
2. **Encrypted at rest with a key the database does not hold.** `pgcrypto` is already installed. Encrypt with a symmetric key held only in the RAG service's environment, so a database dump alone is not a compromise. Supabase Vault is the alternative if you'd rather not manage the key yourself — decide in D-14.
3. **Verified on save.** Fire a minimal, cheap completion against the provider before setting `status = 'active'`. A key that fails validation never reaches `active`, and the teacher finds out immediately rather than 20 seconds into their first generation.
4. **Never logged.** Add the key to your logger's redaction list before writing the first line of this feature, not after an incident.

**Runtime behaviour**

- `generation_runs` gains `key_owner text` (`'platform'` | `'teacher'`) and `credential_id uuid`. Without this you cannot answer "who paid for this run", which is the entire point of the feature.
- Provider errors must be translated, never passed through raw. A teacher seeing `{"error":{"type":"invalid_request_error"...}}` learns nothing. Map to: *"Your Anthropic key was rejected. It may have been revoked — re-add it in Settings."* / *"Your key has no remaining credit."* / *"Rate limited by your provider — try again in a minute."*
- Mid-generation failure on a teacher key must not lose work. Mark the `generation_runs` row `failed` with the mapped reason and keep any questions already produced as drafts.
- Key revoked or expired → set `status = 'rejected'`, surface a persistent banner, fall back to the platform key **only if the teacher is within free quota**.

**Why this pairs with Phase 5.5**

BYO key is the natural free-tier escape hatch: platform key with a small monthly quota, then either bring your own key or upgrade. That relationship is the reason the entitlements phase exists at all — see Phase 5.5.

### Decisions to lock

- **D-10** — embedding model, locked forever (or until a corpus rebuild). Write it down.
- **D-11** — LLM provider and model for generation. Log `model` on every run so a switch is traceable.
- **D-12** — does a regenerated question create a new row or overwrite the draft? Recommendation: new row, discard on reject; keeping rejected drafts is useful training signal for prompt tuning.
- **D-13** — per-teacher generation quota on the **platform** key. Even a soft daily cap prevents one runaway loop emptying the API budget. Superseded in part by BYO keys, but the free tier still needs a ceiling.
- **D-14** — encryption approach for `provider_credentials`: `pgcrypto` with a service-env key, or Supabase Vault. Recommendation: **Vault**, because it removes your own key-rotation burden and the failure mode of an env var accidentally committed. Choose before storing a single real key.
- **D-15** — which providers to accept at v1. Recommendation: **one** (whichever you use for the platform key). Each additional provider is a separate SDK, a separate error taxonomy and a separate structured-output format. Add the second only after the first is boring.

### Gotchas

- `ingestion_jobs.max_attempts` is 3. After that a material sits `failed` forever unless the teacher retries. Give them a retry button and surface `last_error` in plain language.
- `match_chunks` filters on `m.owner_id = auth.uid()` — when called with the service role, `auth.uid()` is null and it returns **nothing**. The RAG worker must either pass through the user's JWT or use its own query path with an explicit owner filter. This will look like "retrieval is broken" and it is not.
- `execute_sql` resets `search_path` per statement and does not inherit session settings.
- Never let a generated question write directly to `questions` with `is_latest = true` before teacher acceptance. Drafts stay drafts.
- A teacher's key is scoped to *their* generations only. If a co-teacher on a shared course triggers generation, whose key pays? Decide it, then make the UI say so before the run starts — a surprise bill is how you lose a user permanently.
- Deleting a `provider_credentials` row must not cascade into `generation_runs`. The historical record of who paid survives the key being removed; use `on delete set null` for `credential_id`.

### Acceptance checklist

- [ ] 200-page PDF: queued → extracting → chunking → embedding → ready, with live status in the UI
- [ ] Scanned PDF fails with a human-readable message, not a stack trace
- [ ] Chunks carry correct `page_from` / `page_to` / `section_heading`
- [ ] Retrieval on an exact identifier ("Banker's Algorithm", "§4.2") beats dense-only retrieval — measure it, don't assume it
- [ ] Generate 15 questions from one material in under 45 s
- [ ] Every generated question links to a source chunk, shown with its page number in the review queue
- [ ] Malformed LLM output fails validation and retries rather than writing garbage
- [ ] Accepted questions land in `questions` + `question_keys` with `authoring_source = 'ai_generated'`
- [ ] A generated test is fully deliverable through Phase 2 with no special-casing
- [ ] `generation_runs` records tokens, latency, model and prompt version for every call
- [ ] Grounding validation flags a deliberately hallucinated answer
- [ ] A teacher adds their own API key; generation runs on it and `generation_runs.key_owner = 'teacher'`
- [ ] `select * from provider_credentials` as that same teacher returns **no ciphertext column** — verify by query, not by inspecting the UI
- [ ] An invalid key is rejected at save time with a plain-language message, never reaching `active`
- [ ] A key revoked mid-session produces a clear banner, not a raw provider error
- [ ] The key never appears in any log line, error report or client-side response payload

---

# Phase 4 — Live Quiz

**Goal:** A teacher launches a live session, students join by room code from their phones, questions are pushed in real time, and the leaderboard updates live.

**Rough size:** 8–10 days

### Prerequisites

Phases 2 and 3 complete. Live quiz reuses the question bank and the grading logic — it is not a parallel implementation.

### Schema surface

`live_sessions` · `live_participants` · `live_answers`
RPC: `generate_room_code()`
Realtime: `live_sessions`, `live_participants`, `live_answers`

### 4.1 — Work breakdown

**4.1.1 — Session creation**
From any existing test. `generate_room_code()` produces the join code; also render it as a QR code. Configure `default_question_seconds`, `scoring_mode` (`correctness` | `speed_bonus` | `streak`), `base_points`, `allow_late_join`, `allow_anonymous`, `show_leaderboard_between`.

**4.1.2 — Host console**
Lobby with live join count. Start / next / pause / end. Per-question live stats: answered count, option distribution, average response time, correct percentage. The end-of-question distribution chart is the teaching moment — make it big and instant.

**4.1.3 — Student join**
`/join` → room code → optional display name if `allow_anonymous`. Phone-first: huge tap targets, one question per screen, a countdown ring, zero chrome. Students will be holding the phone at arm's length in a lecture hall.

**4.1.4 — Realtime**
Supabase Realtime on the three published tables. The host drives `live_sessions.status` (`lobby` → `question_open` → `question_closed` → `paused` → `ended`) and `current_test_question_id` / `question_started_at` / `question_ends_at`; every client reacts to the row change.

**Do not** trust a client-side timer for correctness scoring. Score from the server-stamped gap between `question_started_at` and the answer's `created_at`. A phone with a lagging clock must not win the leaderboard.

**4.1.5 — Leaderboard**
Rank on `live_participants.total_score`, updated by trigger or on answer write.

**Redis Sorted Sets are genuinely the right tool here** if Realtime ranking becomes a bottleneck at 200 concurrent students — `ZADD` / `ZREVRANGE` is exactly this problem. But **do not replace Supabase Realtime with Redis for transport.** Realtime handles fan-out, auth and reconnection; Redis would mean rebuilding all three. Use Redis for the ranking computation only, and only if measurement says you need it.

**4.1.6 — Adaptive difficulty (optional)**
`live_sessions.adaptive_difficulty` exists. Rolling accuracy over the last 3 questions steps the next question's difficulty up or down. Genuinely optional — ship the base experience first.

**4.1.7 — Session results**
Per-student and per-question breakdown, Phase 3 natural-language feedback, CSV export.

### Gotchas

- `allow_anonymous` participants have no `profiles` row. Every join path, scoring path and results path must handle a null `student_id`. Decide early whether anonymous results persist at all.
- Late joiners under `allow_late_join` must not be scored on questions they never saw. Score against questions-presented, not questions-total.
- 200 clients subscribing to one channel is the load profile. Test it with a headless script before the demo, not during it.

### Acceptance checklist

- [ ] Room code generated, QR renders, both work
- [ ] 40 seeded clients join and appear in the lobby within 2 s
- [ ] Question push reaches all clients within 500 ms
- [ ] Speed-bonus scoring computed from server timestamps only
- [ ] Leaderboard correct and stable under 40 simultaneous submissions
- [ ] A client that reloads mid-question rejoins in the correct state
- [ ] Host pause/resume works without desynchronising anyone
- [ ] Late joiner is scored only on questions they were present for
- [ ] Session results export matches the live leaderboard exactly

---

# Phase 5 — Marketing Landing

**Goal:** A public page that explains Parakh to a teacher in 30 seconds and to an evaluator in 3 minutes.

**Rough size:** 3–4 days

Deliberately placed *after* the product works. A landing page built before the product describes an imagined thing.

### Work breakdown

- `(marketing)` route group, static, no auth, its own layout
- Hero: the actual problem — *"Stop writing question papers at 11pm."*
- Three-pillar section: grounded generation · exam delivery · offline mesh
- **Real product screenshots.** Not illustrations, not mockups. The review queue and the runner are your best assets — show them.
- A 60–90 second demo video
- Honest technical page: architecture diagram, the security decisions from `db.md` (split answer keys, no student read path to `questions`, server-stamped timers). An evaluator who reads this will trust the rest of the project.
- Fraunces is allowed to be expressive here — larger optical sizes, tighter leading. This is the one surface where the display face gets room to breathe.
- Both day and night mode must look intentional; the screenshots should show each.

### Acceptance checklist

- [ ] Lighthouse ≥ 95 across performance, accessibility, best practices, SEO
- [ ] Fully static, no auth calls, no layout shift
- [ ] Reads correctly on a 360 px phone
- [ ] Open Graph card renders correctly when the link is shared
- [ ] Every claim on the page is true of the shipped product

---

# Phase 5.5 — Plans & entitlements

*Added September 2026. Requires a new migration — `0014_plans_entitlements.sql`.*

**Goal:** Every limit in the product is enforced by one entitlement check, and the UI can show a teacher what they have and what an upgrade would give them. **No payment gateway is integrated in this phase.**

**Rough size:** 4–6 days for the entitlement layer. The gateway, if it ever ships, is a separate 5–8 days.

### Read this before building it

You raised a payment wall as brainstorming, so here is the honest counter-argument, and then the version I'd actually build.

**The case against integrating PhonePe or Paytm now:**

1. **Merchant onboarding is the blocker, not the code.** PhonePe and Paytm business APIs require a registered business entity, bank account in that entity's name, and in most cases GST registration. A student cannot obtain these quickly, and a sandbox integration you can never take live is a demo of nothing.
2. **It demonstrates nothing technically.** An evaluator looking at Parakh will be impressed by grounded generation, server-authoritative exam delivery and a distance-vector routing protocol over BLE. A checkout redirect is the least interesting code in the repository, and it costs the same weeks as the mesh simulation harness.
3. **It fights idea 1.** If teachers bring their own API key, your marginal cost per teacher approaches zero. Charging for a service that costs you nothing to provide needs a clear answer to "what am I paying for", and right now there isn't one.
4. **Real money means real obligations** — refunds, failed-payment reconciliation, invoices, a support path when a teacher is charged and not upgraded. Every one of those is work you'd be doing instead of Phase 6.

**The version worth building: the entitlement layer without the gateway.**

Almost all the value of a paywall is in the *limits and the upgrade surface*, not the transaction. Build that, and the gateway becomes a one-week bolt-on whenever you actually need it.

```sql
create table public.plans (
  id                  text primary key,        -- 'free' | 'pro' | 'institution'
  name                text not null,
  ai_generations_per_month  int,               -- null = unlimited
  materials_storage_mb      int,
  max_students_per_test     int,
  offline_mesh_enabled      boolean not null default false,
  proctoring_enabled        boolean not null default false,
  requires_own_api_key      boolean not null default false
);

create table public.subscriptions (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references public.profiles(id) on delete cascade,
  plan_id       text not null references public.plans(id),
  status        text not null default 'active'
                  check (status in ('active','past_due','cancelled','trialing')),
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz,
  -- deliberately provider-agnostic; populated only if a gateway ever ships
  external_ref  text,
  created_at    timestamptz not null default now()
);

create table public.usage_counters (
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  period      date not null,                   -- first of month
  metric      text not null,                   -- 'ai_generations' | 'storage_mb'
  used        int  not null default 0,
  primary key (owner_id, period, metric)
);
```

Plus one function, which becomes the single place any limit is decided:

```sql
check_entitlement(p_owner_id uuid, p_metric text, p_requested int default 1)
  returns table (allowed boolean, remaining int, plan_id text, reason text)
```

### Work breakdown

**5.5.1 — Schema + seed plans.** Seed `free` and `pro` with real numbers. The free tier should be genuinely useful — a teacher who cannot finish one real quiz will never come back to pay.

**5.5.2 — One enforcement point.** `check_entitlement()` is called by the NestJS core service before dispatching generation, and by the storage upload path. Not scattered through the UI. The UI *reflects* entitlement; it never *decides* it.

**5.5.3 — Usage dashboard.** "14 of 30 AI generations used this month." Honest, always visible, never a surprise at the moment of use.

**5.5.4 — The BYO-key escape hatch.** This is the key design move. Free plan with a modest platform-key quota; when it runs out, the teacher can either upgrade *or* add their own API key and continue unlimited. That makes the free tier genuinely unlimited for anyone willing to bring a key, which is honest, costs you nothing, and gives the paid tier a clear pitch: *convenience and support, not access.*

**5.5.5 — Upgrade surface, no checkout.** The plan comparison page ships. The "Upgrade" button opens a short interest form, or a `mailto:`. You learn whether anyone wants to pay before you build the ability to take money — which is the correct order.

### Where a paywall must never sit

If a gateway ever does ship, these are hard lines:

- ❌ **Never gate a running exam.** A student mid-attempt must never hit a wall because their teacher's card failed. `past_due` degrades *authoring*, never *delivery*.
- ❌ **Never gate exam results.** Holding a class's marks hostage to a payment is indefensible, and in an institutional context probably contractually void.
- ❌ **Never gate data export.** A teacher must always be able to take their questions and results out.
- ✅ Gate generation volume, storage, student seats per test, proctoring, mesh — things consumed *before* an exam, where a limit is visible in advance.

### Decisions to lock

- **D-16** — do you actually want revenue, or do you want the *architecture* to demonstrate you thought about it? These have different answers. For a placement portfolio, the second is usually the right one, and it's 4 days instead of 4 weeks.
- **D-17** — if a gateway ships: **Razorpay over PhonePe or Paytm.** Better documentation, UPI included, a sandbox you can use immediately, and onboarding a small entity can actually complete. Revisit only if an institution mandates a specific provider.
- **D-18** — is the paying entity the teacher or the institution? Institution billing means seat management, a billing admin role and pooled quotas. Recommendation: teacher-level only at v1.

### Acceptance checklist

- [ ] `check_entitlement()` is the only place any limit is evaluated — grep the codebase to prove it
- [ ] Free-tier teacher hits the generation cap and sees a clear, non-punitive message with both options
- [ ] Adding a personal API key lifts the cap immediately, with no plan change
- [ ] Usage counters reset correctly at a month boundary
- [ ] A `past_due` subscription blocks new generation but leaves every published test fully deliverable
- [ ] Every student-facing surface is completely unaffected by the teacher's plan
- [ ] No payment-provider SDK is present in the repository

---

# Phase 6 — BLE Mesh (Offline Exam)

**Goal:** 100–200 students sit an exam in a hall with no internet. Answers are stored on-device, relayed hop-by-hop to a hall-local exam server, and reconciled to the cloud afterwards with a full audit of what arrived and what didn't.

**Rough size:** 25–40 days. Treat as an independent research track.

### Prerequisites

**Every previous phase complete and stable.** This phase can fail entirely and Parakh is still a complete project. That framing is not defeatism — it is what lets you attempt something genuinely hard without risking the deliverable.

### Schema surface

`exam_server_nodes` · `mesh_devices` · `mesh_sync_batches` · `mesh_packets` · `mesh_link_metrics` · `mesh_node_snapshots` · `mesh_simulation_runs` · `attempt_sync_state`
RPC: `ingest_mesh_packet(...)` — **service role only**

### 6.1 — The single most important architectural fact

> **The mesh tables are a reconciliation log, not the live path.**
>
> Nothing in Supabase is reachable during an offline exam. The hall-local exam server owns its own store. After the exam it uploads a `mesh_sync_batches` row, and a batch processor calls `ingest_mesh_packet()` per packet with the service role.

This means **the mesh is non-critical infrastructure.** The exam runs entirely offline on the device. The mesh is a *delivery mechanism* for results. If every radio in the hall fails, answers are still on 200 devices and can be collected over USB. Design and describe it that way.

### 6.2 — Architecture

```
┌──────────────────────────────────────────────────────────┐
│                    Exam hall (no internet)               │
│                                                          │
│   [S]···[S]···[S]···[S]···[S]···[S]···[S]···[S]          │
│     ╲     │     ╱       ╲    │    ╱      │               │
│      ╲    │    ╱          ╲  │  ╱        │   BLE links   │
│       ╲   │   ╱            ╲ │ ╱         │               │
│        [relay]              [relay]   [relay]            │
│            ╲                  │          ╱               │
│             ╲                 │         ╱                │
│              ────────► [ EXAM SERVER ] ◄─────            │
│                        Rust · local store                │
└──────────────────────────────────┬───────────────────────┘
                                   │ after the exam, over
                                   │ any internet connection
                                   ▼
                    mesh_sync_batches → ingest_mesh_packet()
```

Every student device is simultaneously: **exam client**, **BLE relay**, and **temporary packet store**.

### 6.3 — Work breakdown

**6.3.1 — Shared routing brain (Rust)**

Pure Rust, no I/O, no platform calls. In: link events, neighbour tables, packets, ticks. Out: routing decisions, packets to send. Deterministic.

**Why Rust and why pure:** it lets you run 200 virtual nodes in a simulation harness on a laptop and test partitions, node failures and message storms without owning 200 phones. That simulation harness is worth more than any amount of manual device testing, and `mesh_simulation_runs` exists to record its results.

**6.3.2 — Routing protocol**

RIP-inspired distance-vector, Bluetooth-aware. Cost is **not** hop count alone — it factors link quality (RSSI), packet loss, latency and ACK success rate. The shortest path through a weak link is worse than a longer path through strong ones, and this is the core intellectual contribution of the phase. Record observations in `mesh_link_metrics`.

Split horizon with poisoned reverse for count-to-infinity. Periodic + triggered updates. Route expiry on missed heartbeats.

**6.3.3 — Reliability**

ACKs, retries with backoff, sequence numbers, TTL-based packet expiry. `sync_state` enum tracks the answer lifecycle on-device: `local_only` → `pending` → `forwarded` → `server_acknowledged`.

The student UI shows this honestly. Never claim "submitted" when the state is `local_only`.

**6.3.4 — Security**

Per-device keys provisioned at enrolment. Packets authenticated and encrypted end-to-end so **relays forward without being able to read**. `ingest_mesh_packet(p_auth_verified)` exists precisely so a packet that fails verification is recorded as `rejected_auth` rather than silently dropped.

**6.3.5 — React Native app**

NativeWind for Tailwind parity, Reanimated for the little motion that exists outside the exam surface. Thin native BLE adapters (Kotlin / Swift) over the Rust core via UniFFI or JSI.

The exam runner itself is shared logic from `packages/core` — the same palette state machine, the same timer math, the same scoring rules. **This is the payoff for the zero-browser-globals rule.**

**iOS reality check:** background BLE is heavily restricted. `UIApplication.shared.isIdleTimerDisabled` keeps the screen awake; genuine enforcement needs MDM or Single App Mode. Say so plainly in the report rather than implying a capability iOS does not grant.

**6.3.6 — Hall-local exam server**

Rust. Holds the paper, accepts packets, ACKs, stores locally, serves an invigilator dashboard over local Wi-Fi/USB showing per-device sync state. Post-exam, uploads a `mesh_sync_batches` row.

**6.3.7 — Reconciliation**

Batch processor calls `ingest_mesh_packet()` per packet. Because `responses` is a projection of `response_events` keyed by `packet_id`, this is **idempotent by construction** — duplicate delivery is a no-op, out-of-order is safe, and replaying a batch twice cannot corrupt anything. You *will* replay a batch twice.

The reconciliation report is a deliverable in its own right. `mesh_packets` keeps rejected packets with a reason (`duplicate` · `superseded` · `rejected_auth` · `rejected_stale` · `rejected_unknown_attempt` · `rejected_malformed`).

> An exam where reconciliation reports 12 rejected packets and 3 unreachable attempts is a result a teacher can **act on**. One that silently drops them is not.

Build the UI for that report. It is more impressive than a green tick.

**6.3.8 — Staged validation**

| Stage | Devices | Proves |
|---|---|---|
| 1 | 2 | Link up, packet delivered, ACK received |
| 2 | 5 | Multi-hop routing works |
| 3 | 20 | Relay failure triggers reroute |
| 4 | 50 | Congestion and backoff behave |
| 5 | 100–200 *(simulated)* | Scale, partition healing |
| 6 | 30 *(real hall)* | Actual RF conditions with bodies in the room |

Do not skip to stage 5. Bodies absorb 2.4 GHz; a hall full of students is a materially different RF environment from an empty one.

### Acceptance checklist

- [ ] Rust core passes deterministic simulation for 200 nodes
- [ ] Route converges after a relay node is killed, within a stated bound
- [ ] Answers survive force-quitting the app mid-exam
- [ ] Packets are unreadable by relays *(demonstrate it)*
- [ ] A full batch replayed twice produces identical database state
- [ ] Reconciliation report accounts for every packet: accepted, duplicate, superseded or rejected-with-reason
- [ ] 30-device real-hall test completes with a documented delivery rate
- [ ] Student UI never shows "submitted" for a `local_only` answer

---

# 7. Testing strategy

Proportional to consequence. An exam that loses answers is worse than a landing page that renders badly, so the testing effort is not evenly distributed.

| Layer | Tool | Where it matters most |
|---|---|---|
| Unit | Vitest | `packages/core/domain` — scoring, palette state machine, timer math, version-fork rule. Pure functions, zero mocking. |
| Database | pgTAP or SQL fixtures | RLS policies. **Assert as a student that answer keys are unreachable.** This test is non-negotiable. |
| Integration | Vitest + local Supabase | The five attempt RPCs against a real database with real RLS |
| E2E | Playwright | Full exam run, offline recovery, concurrent students, live quiz join |
| Load | Playwright / k6 | 40 concurrent attempts; 200 live-quiz clients |
| RAG | pytest | Chunking boundaries, retrieval quality on a fixed eval set, Pydantic validation failures |
| Mesh | Rust sim harness | 200 virtual nodes, partitions, node death, message storms |

**The retrieval eval set matters.** Write 30 questions a teacher would actually type against a known document, record the chunks that *should* be retrieved, and score every retrieval change against it. Without this, "the RAG got better" is a feeling.

---

# 8. Deployment & CI

### Hosting

| Service | Platform |
|---|---|
| `apps/web` | Vercel |
| `apps/core` (NestJS) | Railway / Fly.io |
| `apps/rag` (FastAPI) | Railway / Fly.io — needs more RAM than the others |
| Redis | Upstash or a managed instance |
| Postgres + Storage + Realtime + Auth | Supabase |

### CI pipeline

```
lint → typecheck → unit → build
     → SERVICE_ROLE leak grep (fail on any hit under apps/web)
     → packages/core platform-global check
     → migration dry-run against a fresh local database
     → E2E on preview deploy
```

### Migration discipline

1. Write it locally
2. `supabase db reset` and apply from zero — **always from zero**
3. Run the test suite
4. Apply to staging
5. Apply to production
6. `pnpm db:types` and commit the regenerated types

`apply_migration` is atomic. A failure anywhere rolls back the whole file and you resubmit the **entire corrected file**, not the fixed fragment.

---

# 9. Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | Mesh phase consumes the timeline and delivery never gets polished | High | Severe | Build order already mitigates this. **Hold the line.** Mesh starts only when Phases 0–5 are signed off. |
| R2 | Embedding model changed after real ingestion | Medium | High | Lock D-10 before any production upload. Column change = full corpus rebuild. |
| R3 | An exam loses answers under network failure | Low | Severe | Offline queue + `client_seq` + `packet_id` idempotency + sweeper. Test R3 explicitly in E2E. |
| R4 | Answer keys leak to a student | Low | Severe | Structural: separate table, no student policy, `get_attempt_paper` as the only read path. **Assert it in tests.** |
| R5 | Drag-reorder fails on the deferred unique constraint | High | Low | Single-transaction reorder RPC, written in Phase 1 |
| R6 | LLM produces plausible but ungrounded questions | Medium | High | Grounding validation + mandatory review queue + visible source chunk |
| R7 | 200 concurrent students overwhelm Realtime | Medium | Medium | Load test before the demo. Redis Sorted Sets for ranking if needed — transport stays on Realtime. |
| R8 | Collaborator's database work diverges from this plan | Medium | Medium | Migrations are the contract. No schema change outside a numbered migration file, ever. |
| R9 | Demo fails live | Medium | High | Rehearse on staging with seeded data. Record a backup video. Never demo against a database you changed that morning. |
| R10 | iOS BLE restrictions block the mesh on half the devices | High | Medium | Android-first for mesh; document the iOS constraint honestly rather than working around it badly |
| R11 | A teacher's stored API key leaks | Low | Severe | Encrypted at rest with a key outside the database, no readable ciphertext column, redacted from logs. Assert unreadability in tests, exactly as with `question_keys`. |
| R12 | A teacher's key is drained by a runaway generation loop | Medium | High | Per-run token ceiling + per-day run cap enforced by `check_entitlement()`, applied to teacher keys as well as the platform key |
| R13 | Payment integration consumes weeks and ships nothing demoable | Medium | High | Phase 5.5 deliberately stops at the entitlement layer. Gateway only after D-16 is answered honestly. |

---

# 10. Demo script

Twelve minutes, in this order. Ordering is deliberate: the grounded-generation moment and the review queue are the strongest things you have, and they land better once the evaluator has seen a real exam run.

1. **The problem** (30 s) — a teacher writing a paper by hand at 11pm.
2. **Upload** (60 s) — drop a real OS unit PDF. Show it move through extracting → chunking → embedding → ready.
3. **Generate** (90 s) — 15 questions, mixed difficulty, Bloom-tagged.
4. **Review queue** (2 min) — *slow down here.* Show a question next to the exact source chunk and page number. Edit one. Regenerate one. Accept the set. This is the moment that distinguishes Parakh from a ChatGPT prompt.
5. **Assemble & publish** (90 s) — build the test, show the plain-English scheduling preview, walk the publish gate rejecting an invalid test, then publish.
6. **Sit the exam** (3 min) — phone and laptop side by side. Palette, mark-for-review, autosave indicator. **Turn off Wi-Fi mid-exam**, keep answering, turn it back on, watch the queue flush. Submit.
7. **Results** (90 s) — student result, then teacher analytics. Land on `question_performance` and point out the item everyone got wrong — *that's a badly written question, and the platform told you.*
8. **Live quiz** (2 min) — launch a session, have the room join by QR, run three questions, leaderboard live.
9. **Mesh** (90 s) — the architecture diagram and the reconciliation report. Be explicit that the exam runs offline regardless and the mesh only carries results. Show the rejected-packet audit.

**Have a recorded backup of steps 2–4.** Model latency is the one thing in this demo you do not control.

---

# 11. Deferred decisions log

Not forgotten — deliberately postponed. Revisit when the trigger condition fires.

| # | Deferred | Trigger to revisit |
|---|---|---|
| — | Partitioning `proctor_events` and `response_events` by month | First month with real volume |
| — | `halfvec(1536)` migration | Corpus exceeds ~300k chunks |
| — | HNSW tuning (`m`, `ef_construction`, `ef_search`) | When recall is measurable on your own corpus |
| — | Online code judge + sandbox | After Phase 5; everything for it already exists in the schema |
| — | Institution-level admin UI | First real multi-institution deployment |
| — | Soft deletes / audit retention table | If the project's requirements demand retention |
| — | OAuth providers | After Phase 2 |
| — | Adaptive difficulty in live quiz | After base live quiz ships |
| — | Payment gateway integration (Razorpay) | Only after D-16 is answered and someone has said they'd pay |
| — | Institution-level pooled billing and seat management | First institutional customer |
| — | A second LLM provider for BYO keys | After the first is boring |
| — | Question versioning enforced by trigger rather than application logic | If a non-web write path ever appears |

---

# Appendix A — RPC contract reference

Everything a client is permitted to call. If an operation is not on this list, it goes through PostgREST under RLS, or through NestJS with the service role.

### Attempt lifecycle — `authenticated`

```sql
start_attempt(
  p_test_id   uuid,
  p_password  text    default null,
  p_device_id uuid    default null,
  p_preview   boolean default false
) returns attempts
-- raises: AUTH_REQUIRED, TEST_NOT_FOUND, NOT_TEST_OWNER,
--         plus window/attempt-limit/password failures

get_attempt_paper(p_attempt_id uuid) returns jsonb
-- the ONLY student read path to questions.
-- Applies frozen shuffle, strips keys, returns sample coding
-- test cases only, and includes server_now for skew correction.

save_response(
  p_attempt_id       uuid,
  p_test_question_id uuid,
  p_selected_options uuid[]  default '{}',
  p_answer_text      text    default null,
  p_numeric_answer   numeric default null,
  p_answer_json      jsonb   default null,
  p_client_seq       bigint  default 0,
  p_palette_state    palette_state default null
) returns responses
-- raises: ATTEMPT_NOT_FOUND, FORBIDDEN, ATTEMPT_NOT_ACTIVE, DEADLINE_PASSED

submit_attempt(p_attempt_id uuid, p_auto boolean default false)
  returns attempts
-- idempotent; calls grade_attempt() internally
```

### Retrieval — `authenticated`

```sql
match_chunks(
  p_query_embedding vector(1536),
  p_material_ids    uuid[] default null,
  p_match_count     int    default 8,
  p_min_similarity  float  default 0.2
) returns table (chunk_id, material_id, content,
                 page_from, page_to, section_heading, similarity)
-- filters on m.owner_id = auth.uid() — returns NOTHING under the
-- service role unless the caller's JWT is passed through
```

### Service role only — `EXECUTE` revoked from `anon` and `authenticated`

```sql
grade_attempt(p_attempt_id uuid)

ingest_mesh_packet(
  p_batch_id uuid, p_packet_id uuid, p_packet_type text,
  p_attempt_id uuid, p_seq bigint, p_question_ref text,
  p_payload jsonb, p_auth_verified boolean default true,
  p_hop_count smallint default null, p_origin_device uuid default null,
  p_device_ts timestamptz default null, p_received_at timestamptz default null
) returns packet_ingest_status
```

### Authorization helpers — readable from policies and client code

`current_role_of()` · `is_admin()` · `is_teacher()` · `my_institution()` · `is_enrolled(section_id)` · `can_edit_course(course_id)` · `owns_test(test_id)` · `can_take_test(test_id)` · `effective_test_window(test_id, student_id)` · `generate_room_code()`

### Access summary

| Actor | Reach |
|---|---|
| `anon` | Nothing |
| `authenticated` (student) | Own profile, own attempts/responses/results, live participation, proctor event inserts |
| `authenticated` (teacher) | Full CRUD on owned content; read attempts for owned tests |
| `service_role` | Bypasses RLS — FastAPI worker, mesh importer, code judge, sweeper |

---

# Appendix B — Table ownership by phase

| Phase | Tables |
|---|---|
| **0 — Foundation** | `institutions` `profiles` `courses` `class_sections` `enrollments` `course_teachers` |
| **1 — Teacher Core** | `folders` `materials` `questions` `question_options` `question_keys` `question_imports` `question_import_errors` `coding_problems` `coding_test_cases` `coding_reference_solutions` `tests` `test_sections` `test_questions` `test_audiences` `test_accommodations` `proctoring_profiles` |
| **2 — Delivery** | `attempts` `attempt_question_states` `responses` `response_events` `attempt_sync_state` `grades` `manual_grading_queue` `regrade_jobs` `attempt_topic_scores` `attempt_heartbeats` `proctor_events` `proctor_warnings` `integrity_reports` `test_participants` `question_stats` `code_submissions`* |
| **3 — RAG** | `material_chunks` `ingestion_jobs` `generation_runs` `ai_feedback` `provider_credentials`\* |
| **4 — Live Quiz** | `live_sessions` `live_participants` `live_answers` |
| **5.5 — Entitlements** | `plans`\* `subscriptions`\* `usage_counters`\* |
| **6 — Mesh** | `exam_server_nodes` `mesh_devices` `mesh_sync_batches` `mesh_packets` `mesh_link_metrics` `mesh_node_snapshots` `mesh_simulation_runs` |

\* `code_submissions` is written only when the online judge ships (deferred). `provider_credentials`, `plans`, `subscriptions` and `usage_counters` are **new** — they do not exist yet and arrive in migrations `0013` and `0014`.

**52 tables in the applied schema. Every one is owned by exactly one phase.** If a phase needs to write to a table it doesn't own, that's a signal the phase boundary is wrong — stop and reconsider before writing the query.

---

# Appendix C — Sequencing summary

```
Phase 0  Foundation          ████░░░░░░░░  4–6 d    ← 40% done
Phase 1  Teacher Core        ████████████ 10–14 d
Phase 2  Delivery            ███████████████ 14–18 d  ← the critical phase
Phase 3  RAG Service         █████████████ 12–16 d
Phase 4  Live Quiz           █████████     8–10 d
Phase 5  Marketing Landing   ███           3–4 d
Phase 5.5 Plans & entitlements ████        4–6 d    ← no gateway
Phase 6  BLE Mesh            ████████████████████████ 25–40 d  ← independent track
```

**Total to a complete, demoable cloud platform (Phases 0–5.5): roughly 55–74 focused working days.**

Phase 6 is separable. Parakh is a finished, defensible project at the end of Phase 5. Everything after that is upside.

---

*Parakh — grounded assessment, anywhere.*
