# Decisions

Product name, negative-marking scope, and guest result visibility were confirmed with the user directly (Parakh; per-test settings; guests see score only). Everything below was decided in-flight per the brief's instruction to record rather than stop and ask.

- **Mock "backend" persistence.** `apps/web/src/lib/mockApi.ts` persists its in-memory database to `localStorage` (key `parakh:mockdb:v1`) and listens for `storage` events, so a host console tab and a student tab (two separate JS heaps) see consistent data. This is purely a mock convenience — a real backend replaces this file's internals wholesale.
- **Cross-tab live broadcast.** `MockTransport`'s broker is per-JS-heap, but the host console, projector view, and student runner are meant to live in separate tabs. `apps/web/src/providers/transport.tsx` bridges `broadcastQuestion`/`broadcastLeaderboard` across tabs via `BroadcastChannel`, and additionally retains the last broadcast per session in `localStorage` so a tab that opens *after* a broadcast fired (e.g. a student redirected into the live runner once the host starts) still catches up. Live per-question response counts on the host console are read from the persisted mock database (polled), not from the transport broker, for the same cross-tab reason.
- **CSV roster format.** Import expects exactly three columns per line: `rollNumber, name, email`. Malformed rows are flagged individually rather than rejecting the whole paste.
- **AI generation is fully simulated.** `apps/web/src/features/ai/aiFakeGeneration.ts` remixes the seeded OS/DS question bank with synthetic provenance (`chunkLabel: "p. N"`) rather than calling any real extraction/LLM pipeline, per the brief's explicit exclusion of real LLM calls from Phase 1.
- **shadcn/ui primitives were hand-built on Radix, not pulled via the shadcn CLI** (no network registry access assumed) — `apps/web/src/components/ui/*` mirrors the same pattern (Radix primitive + Tailwind + CVA variants) shadcn itself uses.
- **Folder/slide reordering uses explicit controls, not drag-and-drop.** The filmstrip has up/down move buttons and the folder tree has a context menu, instead of a DnD library, to keep the builder's interaction surface small for Phase 1.

## Known gaps against the full brief

Flagging rather than silently shipping half of something:

- Builder keyboard shortcuts: only `⌘D` (duplicate) is wired. `⌘K` command palette, arrow-key slide navigation, and `⌘Enter` preview are not implemented.
- The builder's "Preview" button and the publish screen's "Download PNG" / dedicated printable projector card are not fully wired (the latter falls back to browser print).
- Projector view shows the live question but does not yet reveal the answer distribution on host command or rotate in the leaderboard between questions.
- No explicit dark-mode toggle UI — the token system and CSS support it (`prefers-color-scheme` + `data-theme`), but nothing in the app flips it yet.
- Automated test coverage is concentrated in `packages/core` (28 tests covering the three state machines, scoring, and the offline-first answer queue under 100% transport failure) plus a couple of smoke tests in `apps/web`. The exam runners themselves are verified via manual/Playwright smoke testing (see below), not RTL component tests.

## Verified end-to-end (via Playwright smoke tests, screenshots reviewed manually)

Teacher signup → dashboard (seeded CSE-D / OS / DS data) → test builder (three-pane, real question content) → classes/roster → publish (live/class) → host console lobby → student join (roll-number verification) → host start → student receives the live question across a separate browser tab → student answers → host sees the live response distribution → host locks/reveals → student sees correct/incorrect feedback. All with zero console/page errors.
