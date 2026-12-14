---
name: parakh-ui-design
description: Design rules for building any Parakh UI on the locked "Graphite" design system (neutral grey day and night tokens, Fraunces / IBM Plex). Use this whenever you build, restyle or review a page, screen, component, layout, empty state, error state or UI copy in the Parakh web app or mobile app. That includes the teacher console, question bank, review queue, test builder, exam runner, pre-flight, results, live quiz host/join, invigilator monitor and marketing landing. Use it even when the request only says "make a page for X", "add a component", "style this" or "fix the layout", and even for small tweaks or "just make the dark mode work", because the exam surface has hard rules and every screen must work in both themes.
---

# Parakh UI design

Parakh is an assessment platform for teachers. Its main user is a teacher who wants to stop writing question papers by hand, and every design argument is settled in that person's favour. The second user is a student sitting an exam, often on a mid-range Android phone, and often anxious.

The visual system is already decided. It is called **Graphite**: neutral greys with no colour tint, a day mode and a night mode, the soft Fraunces serif for display, IBM Plex for everything else, and red only for destructive actions. Your job is not to invent a new aesthetic for each screen. Your job is to compose screens inside this system so each one is clear, calm and specific to what it does. Design judgment still matters a lot. It goes into hierarchy, layout, density, states and words, not into palette or typefaces.

## Before you design anything

1. **Read the tokens.** Use `apps/web/styles/globals.css` if it exists. If it doesn't exist yet, use the spec in `build-plan.md` §5.7, which has the full day and night token block and the font setup for `layout.tsx`. The table below describes roles. Exact values live in those files, so never retype them from memory.
2. **Read the primitives.** Look in `packages/ui` for Button, Input, Select, Dialog, Sheet, Table, Badge, Toast, Card, Tabs and EmptyState, and use them. Don't install a component library or pull in shadcn/Radix defaults just to re-theme them. Library defaults bring Inter and motion back in, which the plan forbids.
3. **Identify the surface.** Work out which surface you are on (see "Surfaces" below), because the rules change by surface. The exam runner is effectively a separate product.
4. **Check the build plan** (`build-plan.md`, §5 and the relevant phase) when the screen belongs to a phase with its own layout or acceptance checklist. The runner layout, live quiz behaviour and review queue are all specified there.

## The system

### Colour roles

| Token | Role |
|---|---|
| `background` / `card` | Near-white page and a pure-white card by day. Near-black page and a slightly lifted card by night. The step between them is small on purpose. |
| `foreground` | Near-black by day, near-white by night. Used for body text and most UI. |
| `primary` | The same strongest ink as `foreground`. Primary buttons are ink on the page, not a brand colour, so they flip between dark-on-light and light-on-dark with the theme. |
| `muted` / `accent` / `secondary` | One step off the page, for wells, hovered rows and secondary buttons. |
| `muted-foreground` | Secondary text and metadata. |
| `border` | Hairlines between sections and table rows. |
| `input` | Form field outlines. These are darker than `border` because fields need 3:1 contrast to be findable. Don't use `input` for decorative lines. |
| `ring` | Focus outline. It is the ink colour, so focus is always visible in both themes. |
| `destructive` | The only red in the product. By night it is lighter and carries dark text. |

Use Tailwind classes that map to these tokens (`bg-background`, `text-muted-foreground`, `border-border`, `bg-destructive` …). Never hard-code hex or OKLCH values in components. A hard-coded colour is almost always correct in one theme and broken in the other. If you need a colour the tokens don't provide, raise it with the user rather than adding it quietly. A new token changes the system, so it isn't a local fix.

**Red means "this will destroy something."** Use it for delete, discard, revoke, end session and similar actions. Don't use it for wrong answers, low scores, timers running out, integrity warnings, validation hints or "offline". Students learn what colours mean, and if red stands for failure, the brand teaches failure. For states like correct/incorrect, answered/unanswered, or risk levels, use **shape, fill, weight, an icon, or a text label** in ink and muted tones. As a bonus, these then hold up for colour-blind users and on cheap screens.

### Day and night

Every screen ships in both themes. The theme follows the OS on first visit, and a toggle overrides it (via `next-themes` with `data-theme` on `<html>`). In practice:

- Style only through tokens, and the night mode comes for free. Reach for the `dark:` variant only when something genuinely differs by theme beyond its colour, such as an illustration or screenshot that needs a night version. Never use `dark:` to patch a colour you hard-coded.
- Images and screenshots need a night variant, or a frame that keeps a light image from glaring on a dark page.
- Shadows barely show at night. Elevation there comes from the lighter `card` and `border`, so don't rely on a shadow to separate things.
- Check every screen you build in both themes before calling it done.
- Exam surface: the runner follows the student's chosen theme, but the toggle is never inside the runner. It lives in the app header and on pre-flight. Switching theme repaints colours only, with no transition and no layout change.

### Typography

- **Fraunces** is for display and headings only: page titles, section headings, the marketing hero. Always set its `SOFT` axis to 100 through the shared `font-display` utility. The soft, rounded terminals are the reason this face was chosen, and at the default setting it turns sharp. Use weight 400 for large display sizes and 500 for small headings, never above 600. Size does most of the hierarchy work. Never use it for body text in the exam runner. Question stems and options stay in Plex Sans.
- **IBM Plex Sans** is for all body copy and all UI (weights 400/500/600).
- **IBM Plex Mono** is for timers, room codes, question numbers, seat and device IDs, join codes, and code. Plex Sans and Mono share a skeleton, so mixing them reads as one system. Use mono where the content really is a code or a counter, not as decoration for small labels.
- **Inter, Space Grotesk and Instrument Serif are banned.** Instrument Serif was the old display face, so watch for it in older snippets. Check for all three when you pull in any third-party component.

Use sentence case. Don't put all-caps tracked-out eyebrows above headings: a heading that needs a label above it is usually the wrong heading. Use tabular numerals (`tabular-nums`) anywhere numbers update or line up in columns: timers, scores, counts and tables. Keep running text under about 75 characters per line.

### Shape, space, elevation

The look is quiet and neutral, so hierarchy comes from hairline borders, spacing and type, and shadows stay rare (they disappear at night anyway). Don't chop every screen into identical rounded cards with soft grey shadows. Use a Card when content is a separate object you can act on (a test, a material, a question). Use plain sections divided by space or a hairline when content is just part of a page. Give tables and lists room. Teachers scan question banks with 200+ items, so density there is a feature.

## Surfaces

Every surface uses the same tokens, but they differ in temperament.

### Teacher console (`(teacher)` route group)
This covers the library, question bank, tests, live, results and settings. It is a working tool that teachers spend hours in. Favour density, keyboard reach, bulk actions and good tables. Light motion that responds to a user action (a sheet opening, a row expanding, a "Saved" confirmation) is fine. Decorative motion is not. Every list needs a real empty state that tells the teacher what to do next: "Upload a PDF to start generating questions", not "No materials".

### Review queue (Phase 3)
This screen shows a generated question on the left and **the source chunk with its page number on the right**, with Accept, Edit, Regenerate and Reject actions, plus bulk accept. The plan calls this the screen teachers will judge Parakh on. Spend your design effort here. The question and its evidence should be readable side by side without scrolling on a laptop. Make the page reference prominent, because "this came from page 34" is the product's core promise.

### Exam surface (`(exam)` route group, `[data-surface="exam"]`)
This covers pre-flight, the runner and submission. Its rules are stricter than anywhere else in the app:

- **No motion at all.** `globals.css` already kills animations and transitions under `[data-surface="exam"]`. Don't fight it, and don't add Framer Motion, skeleton shimmer or toasts that slide in.
- **No layout shift after first paint.** Reserve fixed space for the timer, palette and question body before data arrives. Use fixed-size placeholders, not shimmer.
- **No chrome.** The exam has its own root layout: no sidebar, no app nav, no toast stack.
- **The timer** uses Plex Mono with `tabular-nums` and counts down from server time. At T−5:00 and T−1:00 it changes weight and a non-modal notice appears. Never use red, flashing or sound.
- **The palette** must tell the five `palette_state` values apart (`not_visited`, `not_answered`, `answered`, `marked`, `answered_and_marked`) by fill and shape, not by hue. Include a legend.
- **Saving status is always visible and always honest:** "Saving…", "Saved 3s ago", "Offline — your answers are stored on this device."
- **`DEADLINE_PASSED`** gets a full-screen, calm, non-red state, such as: "Time's up — your answers up to the deadline were saved." Never show it as an error toast. It is the most frightening thing a student can see.
- **Phones:** the runner must be fully usable one-handed at 360 px wide. The palette becomes a bottom sheet, and touch targets are at least 44 px.
- **Teacher preview mode** must be labelled unmistakably, so a teacher never confuses it with a real attempt.
- **Pre-flight** has one clear primary action. Starting an attempt uses up one of the student's limited attempts, so the button says what happens ("Start attempt 1 of 2") and sits after the readiness check, not before it.

### Student pages outside the exam
This covers the dashboard, results and feedback. It is calm and plain. Results respect what the server returns: never fetch answer keys and hide them on the client. Present scores neutrally. A low score is information, not an alarm.

### Live quiz
- **Host console:** this is projected in a lecture hall. Make the end-of-question distribution chart big and instant, because it is the teaching moment. The room code is in large mono type with a QR code.
- **Student join:** phone-first, held at arm's length. Use huge tap targets, one question per screen, a countdown ring and zero chrome. Of all the non-marketing surfaces, this one can have the most energy, but energy should come from scale and contrast within the tokens, not from new colours. Answer feedback still follows the no-red rule.

### Invigilator monitor and integrity reports
Proctoring records *presence and focus*. It cannot see a second monitor or a phone under the desk. Copy and visuals must not overclaim. Say "Left the exam tab 3 times", not "Cheating detected". Show risk levels with labels and weight, never alarm-red.

### Marketing landing (`(marketing)`, Phase 5)
This is the one place Fraunces is allowed to be expressive, with larger optical sizes and tighter leading, and the display type gets room to breathe. The hero must look intentional in both day and night. The hero states the real problem ("Stop writing question papers at 11pm."). Use **real product screenshots** of the review queue and the runner, not illustrations. Every claim must be true of the shipped product. It must be fully static, have no layout shift and score Lighthouse ≥ 95.

## Writing the words

Words in the UI exist to make it easier to understand and use. Write from the user's point of view in plain language: a teacher "uploads material", they don't "create an ingestion job".

- **Buttons say exactly what happens**, and an action keeps the same name through the whole flow. A "Publish test" button leads to a "Test published" confirmation.
- **Errors explain what happened and what to do.** They never apologise and are never vague. Use the copy from the central error map in `packages/core/domain/errors.ts` (build plan §5.2) rather than writing new wording for RPC errors.
- **Empty states point to the next action.**
- Keep the tone calm, especially on student-facing surfaces. Students in an exam are already stressed, so the interface should lower the temperature.

## How to work

1. **Plan briefly before coding.** State the surface, which primitives you'll use, the hierarchy (what the eye should land on first, second and third), and sketch the layout as a small ASCII wireframe. Cover the states the screen can be in: loading, empty, error, offline and, for exam surfaces, deadline passed.
2. **Check the plan against this skill.** Look for red where it doesn't belong, motion or layout shift on the exam surface, serif in exam body text, a banned font, a hard-coded colour, anything that only works in one theme, a missing empty or error state, or a touch target under 44 px. Fix these before you write code.
3. **Build** with tokens and `packages/ui` primitives. Watch CSS specificity: utility classes fighting a component's base classes is the usual cause of spacing bugs.
4. **Critique** the result. If you can render it, screenshot it at 360 px and at laptop width, in both day and night, and actually look. Check keyboard focus, contrast, and reduced motion outside the exam. Then remove one thing that isn't earning its place.

## Delivery note

Server components, route handlers, middleware, and anything importing `@supabase/ssr` or `next/font/google` cannot run in the artifact previewer. Deliver those as code in the repo or inline in chat, not as preview artifacts (build plan §5.6). Plain client components, CSS and TypeScript modules preview fine.
