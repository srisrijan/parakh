# Graph Report - parakh  (2026-10-12)

## Corpus Check
- 176 files · ~114,889 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .css 1)

## Summary
- 1571 nodes · 3975 edges · 186 communities (73 shown, 113 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 37 edges (avg confidence: 0.84)
- Token cost: 1,200 input · 700 output

## Community Hubs (Navigation)
- Consolidated schema.sql
- Teacher Tables & Classes
- Core Package Domain
- Teacher Dialogs & Proctoring
- Question Bank & Editor
- Delivery RPCs (0016)
- Student Dashboard & Results
- Attempts Schema (schema/)
- Attempts Migration (supabase/)
- Test Builder Tabs
- Question Bank Schema (schema/)
- Question Bank Migration (supabase/)
- Identity Org Schema (schema/)
- Identity Org Migration (supabase/)
- Auth Forms
- Exam Session Types
- UI Package Deps
- Web Proctoring Adapter
- Tests Scheduling Schema (schema/)
- Tests Scheduling Migration (supabase/)
- SQL Functions (schema/)
- SQL Functions Migration (supabase/)
- Exam Question View & UI
- Exam Timer & Core Exports
- App Shell Layouts
- Answer Sync Queue
- Route Pages & Config
- Exam Palette & Runner
- IndexedDB Sync Store
- Root Workspace Config
- Build Plan & Decisions
- E2E Timing Script
- Offline Mesh Schema (schema/)
- Offline Mesh Migration (supabase/)
- Graphite Design Rules
- Web App Package
- E2E Preview Regrade
- Architecture Decisions D-01–D-10
- Teacher Library Upload
- CI Guard Scripts
- Web Runtime Deps
- Supabase Auth Middleware
- Folder Tree
- Build Progress Log
- Content RAG Schema (schema/)
- Content RAG Migration (supabase/)
- Base TS Config
- Auth Shell & Landing
- Web TS Config
- Proctoring Schema (schema/)
- Proctoring Migration (supabase/)
- Turbo Pipeline
- Root Layout & Fonts
- Core Domain Types
- Analytics Schema (schema/)
- Analytics Migration (supabase/)
- E2E 40-Student Load
- Attempt Loader & Errors
- Exam Preflight
- Generated DB Types
- README & Roadmap
- Web Dev Deps
- Exam Layout & Session Routing
- Schedule Formatting
- Live Sessions Schema (schema/)
- Live Sessions Migration (supabase/)
- Workspace & Guardrails
- Scoring Engine
- Core TS Config
- UI TS Config
- Enum Case Casts (0017)
- Web NPM Scripts
- RLS Helpers (schema/)
- RLS Helpers Migration (supabase/)
- Discrimination Fix (0018)
- Parakh App Icon (favicon)

## God Nodes (most connected - your core abstractions)
1. `sb()` - 89 edges
2. `unwrap()` - 78 edges
3. `Button` - 78 edges
4. `cn()` - 75 edges
5. `Placeholder()` - 57 edges
6. `next` - 53 edges
7. `Input` - 51 edges
8. `toastError()` - 47 edges
9. `toast()` - 44 edges
10. `EmptyState()` - 43 edges

## Surprising Connections (you probably didn't know these)
- `Answer Keys in Separate Table (question_keys)` --semantically_similar_to--> `Secrets Matrix (service-role never in web)`  [INFERRED] [semantically similar]
  schema/README.md → build-plan.md
- `Mesh Is Reconciliation Log, Not Live Path` --semantically_similar_to--> `Mesh Tables Are Reconciliation Log`  [INFERRED] [semantically similar]
  build-plan.md → schema/README.md
- `Migration 0018_discrimination_fix` --conceptually_related_to--> `Preview Attempts First-Class (is_preview)`  [AMBIGUOUS]
  progress.md → schema/README.md
- `Parakh Phase-by-Phase Build Plan` --references--> `Parakhs Supabase Schema README`  [INFERRED]
  build-plan.md → schema/README.md
- `ForgotPasswordPage()` --calls--> `Button`  [EXTRACTED]
  apps/web/src/app/(auth)/forgot-password/page.tsx → packages/ui/src/button.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Structural exam integrity guarantees** — schema_readme_answer_keys_separate_table, schema_readme_students_never_read_questions, schema_readme_server_stamped_timers, schema_readme_responses_projection_of_events, schema_readme_preview_attempts_first_class [EXTRACTED 1.00]
- **Exam surface hard rules** — _claude_skills_parakh_ui_design_skill_exam_surface, _claude_skills_parakh_ui_design_skill_deadline_passed_state, _claude_skills_parakh_ui_design_skill_palette_states, _claude_skills_parakh_ui_design_skill_preflight, _claude_skills_parakh_ui_design_skill_red_means_destructive_rule [EXTRACTED 1.00]
- **Parakh build phase sequence** — build_plan_phase_0_foundation, build_plan_phase_1_teacher_core, build_plan_phase_2_delivery, build_plan_phase_3_rag_service, build_plan_phase_4_live_quiz, build_plan_phase_5_marketing_landing, build_plan_phase_5_5_entitlements, build_plan_phase_6_ble_mesh [EXTRACTED 1.00]

## Communities (186 total, 113 thin omitted)

### Community 0 - "Consolidated schema.sql"
Cohesion: 0.11
Nodes (53): public.ai_feedback, public.attempt_heartbeats, public.attempt_question_states, public.attempt_sync_state, public.attempt_topic_scores, public.attempts, public.class_sections, public.code_submissions (+45 more)

### Community 1 - "Teacher Tables & Classes"
Cohesion: 0.16
Nodes (40): ClassesView(), Course, RosterDialog(), Section, LibraryView(), BankView(), ErrorTable(), ImportView() (+32 more)

### Community 2 - "Core Package Domain"
Cohesion: 0.08
Nodes (35): devDependencies, typescript, vitest, exports, ./types, typescript, main, name (+27 more)

### Community 3 - "Teacher Dialogs & Proctoring"
Cohesion: 0.18
Nodes (40): CourseDialog(), randomCode(), SectionDialog(), download(), BLANK, ProctoringView(), Profile, ProfileDialog() (+32 more)

### Community 4 - "Question Bank & Editor"
Cohesion: 0.10
Nodes (21): RowMenu(), Row, EditQuestion(), SAMPLES, NewQuestion(), Page(), metadata, QuestionsPage() (+13 more)

### Community 5 - "Delivery RPCs (0016)"
Cohesion: 0.10
Nodes (16): private.recompute_attempt_score(), private.sweep_expired_attempts(), public.get_attempt_paper(), public.get_attempt_result(), public.get_test_preflight(), public.grade_attempt(), public.grade_response_manual(), public.issue_warning() (+8 more)

### Community 6 - "Student Dashboard & Results"
Cohesion: 0.14
Nodes (23): StudentClasses(), DashboardView(), Group(), TestCard(), JoinClass(), StudentResult(), LivePage(), metadata (+15 more)

### Community 7 - "Attempts Schema (schema/)"
Cohesion: 0.13
Nodes (27): attempt_question_states_touch, attempt_sync_state_touch, attempts_live_idx, attempts_single_active, attempts_student_idx, attempts_test_idx, attempts_touch, code_submissions_attempt_idx (+19 more)

### Community 8 - "Attempts Migration (supabase/)"
Cohesion: 0.13
Nodes (27): attempt_question_states_touch, attempt_sync_state_touch, attempts_live_idx, attempts_single_active, attempts_student_idx, attempts_test_idx, attempts_touch, code_submissions_attempt_idx (+19 more)

### Community 9 - "Test Builder Tabs"
Cohesion: 0.15
Nodes (24): OverviewView(), Builder(), Page(), Tab, TestRow, Group, groupPaper(), PaperTab() (+16 more)

### Community 10 - "Question Bank Schema (schema/)"
Cohesion: 0.12
Nodes (23): coding_problems_touch, coding_test_cases_sample_idx, public.coding_problems, public.coding_reference_solutions, public.coding_test_cases, public.question_import_errors, public.question_imports, public.question_keys (+15 more)

### Community 11 - "Question Bank Migration (supabase/)"
Cohesion: 0.12
Nodes (23): coding_problems_touch, coding_test_cases_sample_idx, public.coding_problems, public.coding_reference_solutions, public.coding_test_cases, public.question_import_errors, public.question_imports, public.question_keys (+15 more)

### Community 12 - "Identity Org Schema (schema/)"
Cohesion: 0.14
Nodes (25): class_sections_course_idx, class_sections_touch, courses_owner_idx, courses_touch, enrollments_student_idx, institutions_touch, on_auth_user_created, profiles_guard_role (+17 more)

### Community 13 - "Identity Org Migration (supabase/)"
Cohesion: 0.14
Nodes (25): class_sections_course_idx, class_sections_touch, courses_owner_idx, courses_touch, enrollments_student_idx, institutions_touch, on_auth_user_created, profiles_guard_role (+17 more)

### Community 14 - "Auth Forms"
Cohesion: 0.22
Nodes (18): ForgotPasswordPage(), onSubmit(), LoginForm(), onSubmit(), LoginPage(), metadata, ResetPasswordPage(), onSubmit() (+10 more)

### Community 15 - "Exam Session Types"
Cohesion: 0.11
Nodes (16): Warning, AttemptResult, MyTest, Paper, PaperQuestion, Preflight, ResultItem, AnswerValue (+8 more)

### Community 16 - "UI Package Deps"
Cohesion: 0.07
Nodes (26): dependencies, class-variance-authority, clsx, tailwind-merge, devDependencies, react, @types/react, @types/react-dom (+18 more)

### Community 17 - "Web Proctoring Adapter"
Cohesion: 0.11
Nodes (8): useExamSession(), WebProctoringAdapter, DEFAULT_PROFILE, ProctorEvent, ProctorEventType, ProctoringAdapter, ProctoringCapabilities, ProctoringProfile

### Community 18 - "Tests Scheduling Schema (schema/)"
Cohesion: 0.15
Nodes (17): proctoring_profiles_touch, public.can_take_test(), public.owns_test(), public.proctoring_profiles, public.recalc_test_total_marks(), public.test_accommodations, public.test_audiences, public.test_participants (+9 more)

### Community 19 - "Tests Scheduling Migration (supabase/)"
Cohesion: 0.15
Nodes (17): proctoring_profiles_touch, public.can_take_test(), public.owns_test(), public.proctoring_profiles, public.recalc_test_total_marks(), public.test_accommodations, public.test_audiences, public.test_participants (+9 more)

### Community 20 - "SQL Functions (schema/)"
Cohesion: 0.12
Nodes (7): public.effective_test_window(), public.get_attempt_paper(), public.grade_attempt(), public.ingest_mesh_packet(), public.save_response(), public.start_attempt(), public.submit_attempt()

### Community 21 - "SQL Functions Migration (supabase/)"
Cohesion: 0.12
Nodes (7): public.effective_test_window(), public.get_attempt_paper(), public.grade_attempt(), public.ingest_mesh_packet(), public.save_response(), public.start_attempt(), public.submit_attempt()

### Community 22 - "Exam Question View & UI"
Cohesion: 0.23
Nodes (15): QuestionView(), Row(), toggleOption(), ButtonProps, cn(), Label(), Textarea, badgeVariants (+7 more)

### Community 23 - "Exam Timer & Core Exports"
Cohesion: 0.13
Nodes (8): TimerDisplay(), useCountdown(), editForks(), computeSkew(), formatClock(), remainingMs(), serverNow(), timerPhase

### Community 24 - "App Shell Layouts"
Cohesion: 0.17
Nodes (16): StudentLayout(), TeacherLayout(), SignOutButton(), NAV, StudentHeader(), Account(), NAV, NavLinks() (+8 more)

### Community 25 - "Answer Sync Queue"
Cohesion: 0.12
Nodes (3): AnswerSyncQueue, backoffMs(), MemorySyncStore

### Community 26 - "Route Pages & Config"
Cohesion: 0.10
Nodes (14): config, metadata, StudentHome(), ClassesPage(), metadata, LibraryPage(), metadata, metadata (+6 more)

### Community 27 - "Exam Palette & Runner"
Cohesion: 0.18
Nodes (14): Palette(), PaletteCell(), PaletteLegend(), Calm(), Runner(), Screen, SaveStatus(), TimeNotice() (+6 more)

### Community 28 - "IndexedDB Sync Store"
Cohesion: 0.14
Nodes (7): bumpSeq(), ensureSeqAtLeast(), IdbSyncStore, memSeq, seqKey(), tx(), SyncStore

### Community 29 - "Root Workspace Config"
Cohesion: 0.10
Nodes (19): devDependencies, turbo, typescript, typescript, name, packageManager, private, scripts (+11 more)

### Community 30 - "Build Plan & Decisions"
Cohesion: 0.11
Nodes (15): Marketing Landing Surface, Parakh Phase-by-Phase Build Plan, Decision D-02: Student Self-Signup, Teacher Invite, Decision D-04: Fork-on-Edit Questions, Deferred Decisions Log, 12-Minute Demo Script, FastAPI RAG Service, Naming History (Nikash → CodeAssess Pro → Parakh) (+7 more)

### Community 31 - "E2E Timing Script"
Cohesion: 0.11
Nodes (13): a2, a3, a4, at(), env, id, me, paper (+5 more)

### Community 32 - "Offline Mesh Schema (schema/)"
Cohesion: 0.20
Nodes (14): mesh_batches_test_idx, mesh_link_metrics_batch_idx, mesh_node_snapshots_batch_idx, mesh_packets_attempt_idx, mesh_packets_batch_idx, mesh_packets_rejected_idx, public.exam_server_nodes, public.mesh_batch_reconciliation (+6 more)

### Community 33 - "Offline Mesh Migration (supabase/)"
Cohesion: 0.20
Nodes (14): mesh_batches_test_idx, mesh_link_metrics_batch_idx, mesh_node_snapshots_batch_idx, mesh_packets_attempt_idx, mesh_packets_batch_idx, mesh_packets_rejected_idx, public.exam_server_nodes, public.mesh_batch_reconciliation (+6 more)

### Community 34 - "Graphite Design Rules"
Cohesion: 0.15
Nodes (14): Parakh UI Design Skill, Day and Night Themes (next-themes data-theme), Exam Surface ([data-surface="exam"]), Invigilator Monitor & Integrity Reports, Live Quiz Host/Join Surface, Question Palette Five States, Exam Pre-flight, Teacher Console Surface (+6 more)

### Community 35 - "Web App Package"
Cohesion: 0.11
Nodes (17): react, @types/react, @types/react-dom, typescript, name, private, version, @parakh/core (+9 more)

### Community 36 - "E2E Preview Regrade"
Cohesion: 0.12
Nodes (14): a, after, before, env, items, opts, paper, r1 (+6 more)

### Community 37 - "Architecture Decisions D-01–D-10"
Cohesion: 0.12
Nodes (8): Decision D-07: Keep attempts_single_active, Decision D-10: Embedding Model Locked, Parakhs Supabase Schema README, attempts_single_active Partial Unique Index, Migration File Map 0001–0012, Not Included Deliberately (partitioning, soft deletes), test_questions Deferrable Unique (test_id, position), Who Writes What (anon/authenticated/service_role)

### Community 38 - "Teacher Library Upload"
Cohesion: 0.21
Nodes (14): Item, Material, STATUS, UploadDialog(), add(), start(), ACCEPT, checkFile() (+6 more)

### Community 39 - "CI Guard Scripts"
Cohesion: 0.22
Nodes (9): files, files, colours, files, fonts, report(), scan(), SKIP (+1 more)

### Community 40 - "Web Runtime Deps"
Cohesion: 0.14
Nodes (14): dependencies, lucide-react, next, next-themes, @parakh/core, @parakh/ui, qrcode, react (+6 more)

### Community 41 - "Supabase Auth Middleware"
Cohesion: 0.21
Nodes (9): GET(), updateSession(), supabaseServer(), config, middleware(), PROTECTED, Database, @supabase/ssr (+1 more)

### Community 42 - "Folder Tree"
Cohesion: 0.26
Nodes (12): FolderTree(), moveFolder(), onDrop(), pathOf(), Props, TreeCtx, TreeCtxValue, buildTree() (+4 more)

### Community 43 - "Build Progress Log"
Cohesion: 0.15
Nodes (12): NestJS Core Service, Phase 2 — Delivery, Parakh Build Progress Log, AnswerSyncQueue (sync.ts), Auto-Submit Sweeper (pg_cron), Known Gaps (commit 0013–0015, Supabase CLI), Migration 0016_delivery (holes H5–H8), Migration 0017_enum_case_casts (H9) (+4 more)

### Community 44 - "Content RAG Schema (schema/)"
Cohesion: 0.20
Nodes (8): folders_cycle_check, folders_parent_idx, folders_touch, folders_unique_child_name, folders_unique_root_name, ingestion_jobs_touch, materials_touch, public.folders

### Community 45 - "Content RAG Migration (supabase/)"
Cohesion: 0.20
Nodes (8): folders_cycle_check, folders_parent_idx, folders_touch, folders_unique_child_name, folders_unique_root_name, ingestion_jobs_touch, materials_touch, public.folders

### Community 46 - "Base TS Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution, noEmit (+5 more)

### Community 47 - "Auth Shell & Landing"
Cohesion: 0.37
Nodes (8): DonePage(), Home(), AuthShell(), FloatingPaths(), OPTIONS, ThemeToggle(), Wordmark(), buttonVariants

### Community 48 - "Web TS Config"
Cohesion: 0.15
Nodes (12): compilerOptions, allowJs, incremental, jsx, lib, noUncheckedIndexedAccess, paths, plugins (+4 more)

### Community 49 - "Proctoring Schema (schema/)"
Cohesion: 0.29
Nodes (9): attempt_heartbeats_stale_idx, proctor_events_attempt_idx, proctor_events_severity_idx, proctor_warnings_attempt_idx, public.attempt_heartbeats, public.integrity_reports, public.invigilator_monitor, public.proctor_events (+1 more)

### Community 50 - "Proctoring Migration (supabase/)"
Cohesion: 0.29
Nodes (9): attempt_heartbeats_stale_idx, proctor_events_attempt_idx, proctor_events_severity_idx, proctor_warnings_attempt_idx, public.attempt_heartbeats, public.integrity_reports, public.invigilator_monitor, public.proctor_events (+1 more)

### Community 51 - "Turbo Pipeline"
Cohesion: 0.15
Nodes (12): dependsOn, outputs, cache, persistent, $schema, tasks, build, dev (+4 more)

### Community 52 - "Root Layout & Fonts"
Cohesion: 0.22
Nodes (8): display, metadata, mono, RootLayout(), sans, viewport, Providers(), next-themes

### Community 53 - "Core Domain Types"
Cohesion: 0.18
Nodes (10): Attempt, Enums, Folder, Material, PaletteStateEnum, Question, Tables, Test (+2 more)

### Community 54 - "Analytics Schema (schema/)"
Cohesion: 0.25
Nodes (4): public.question_performance, public.student_progress, public.student_topic_mastery, public.test_analytics

### Community 55 - "Analytics Migration (supabase/)"
Cohesion: 0.25
Nodes (4): public.question_performance, public.student_progress, public.student_topic_mastery, public.test_analytics

### Community 56 - "E2E 40-Student Load"
Cohesion: 0.22
Nodes (8): bad, env, N, ok, sessions, signIn(), sleep(), started

### Community 57 - "Attempt Loader & Errors"
Cohesion: 0.24
Nodes (8): AttemptLoader(), metadata, Page(), errorCode(), ErrorKind, isDeadlinePassed(), MAP, MappedError

### Community 58 - "Exam Preflight"
Cohesion: 0.33
Nodes (8): metadata, Page(), BLOCKED, Check, deviceId(), Preflight(), Shell(), storageAvailable()

### Community 59 - "Generated DB Types"
Cohesion: 0.20
Nodes (9): CompositeTypes, Constants, DatabaseWithoutInternals, DefaultSchema, Enums, Json, Tables, TablesInsert (+1 more)

### Community 60 - "README & Roadmap"
Cohesion: 0.22
Nodes (8): Review Queue Screen, Phase 3 — RAG Service, Phase 6 — BLE Mesh, Parakh README, Offline Exams over BLE Mesh, Current State Table, Exam Delivery Like a Real Exam, Grounded Question Generation

### Community 61 - "Web Dev Deps"
Cohesion: 0.22
Nodes (9): devDependencies, @playwright/test, tailwindcss, @tailwindcss/postcss, @types/node, @types/qrcode, @types/react, @types/react-dom (+1 more)

### Community 62 - "Exam Layout & Session Routing"
Cohesion: 0.39
Nodes (6): ExamLayout(), GET(), getSessionProfile, homeFor(), Profile, server-only

### Community 63 - "Schedule Formatting"
Cohesion: 0.42
Nodes (8): at(), describeSchedule(), fmtDay(), fmtTime(), mins(), sameDay(), ScheduleFields, ScheduleOptions

### Community 64 - "Live Sessions Schema (schema/)"
Cohesion: 0.31
Nodes (4): live_sessions_active_idx, live_sessions_host_idx, live_sessions_touch, public.live_sessions

### Community 65 - "Live Sessions Migration (supabase/)"
Cohesion: 0.31
Nodes (4): live_sessions_active_idx, live_sessions_host_idx, live_sessions_touch, public.live_sessions

### Community 66 - "Workspace & Guardrails"
Cohesion: 0.25
Nodes (6): packages/ui Primitives, pnpm Workspace Config, apps/* workspace packages, packages/* workspace packages, CI Guard Scripts (check-secrets, check-core-globals, check-tokens), Tech Stack

### Community 67 - "Scoring Engine"
Cohesion: 0.36
Nodes (7): ItemOutcome, normalizeText(), scoreAttempt(), scoreItem(), ScoringInput, ScoringKey, setsEqual()

### Community 68 - "Core TS Config"
Cohesion: 0.29
Nodes (6): compilerOptions, lib, types, extends, include, ../../tsconfig.base.json

### Community 69 - "UI TS Config"
Cohesion: 0.29
Nodes (6): compilerOptions, jsx, lib, extends, include, ../../tsconfig.base.json

### Community 71 - "Web NPM Scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 72 - "RLS Helpers (schema/)"
Cohesion: 0.47
Nodes (3): public.can_see_results(), public.owns_attempt(), public.teaches_attempt()

### Community 73 - "RLS Helpers Migration (supabase/)"
Cohesion: 0.47
Nodes (3): public.can_see_results(), public.owns_attempt(), public.teaches_attempt()

## Ambiguous Edges - Review These
- `Parakh Phase-by-Phase Build Plan` → `Parakh README`  [AMBIGUOUS]
  redme.md · relation: references
- `Parakh Build Progress Log` → `Current State Table`  [AMBIGUOUS]
  redme.md · relation: conceptually_related_to
- `Migration 0018_discrimination_fix` → `Preview Attempts First-Class (is_preview)`  [AMBIGUOUS]
  progress.md · relation: conceptually_related_to

## Knowledge Gaps
- **49 isolated node(s):** `@parakh/core`, `@parakh/ui`, `qrcode`, `react`, `react-dom` (+44 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 570 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **113 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `Route Pages & Config` to `Teacher Tables & Classes`, `Web App Package`, `Question Bank & Editor`, `Teacher Dialogs & Proctoring`, `Student Dashboard & Results`, `Supabase Auth Middleware`, `Test Builder Tabs`, `Auth Forms`, `Auth Shell & Landing`, `Root Layout & Fonts`, `App Shell Layouts`, `Attempt Loader & Errors`, `Exam Preflight`, `Exam Palette & Runner`, `Exam Layout & Session Routing`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `@parakh/core`, `@parakh/ui`, `qrcode` to the rest of the system?**
  _49 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Consolidated schema.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.11168831168831168 - nodes in this community are weakly interconnected._
- **Why does `@supabase/supabase-js` connect `Supabase Auth Middleware` to `E2E 40-Student Load`, `Web App Package`, `E2E Preview Regrade`, `E2E Timing Script`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Should `Core Package Domain` be split into smaller, more focused modules?**
  _Cohesion score 0.07585568917668825 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Parakh Phase-by-Phase Build Plan` and `Parakh README`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._
- **What is the exact relationship between `Parakh Build Progress Log` and `Current State Table`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._