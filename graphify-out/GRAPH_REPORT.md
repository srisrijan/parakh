# Graph Report - parakh  (2026-10-13)

## Corpus Check
- 178 files · ~115,812 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .css 1)

## Summary
- 1592 nodes · 4015 edges · 177 communities (62 shown, 115 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 41 edges (avg confidence: 0.84)
- Token cost: 46,117 input · 0 output

## Community Hubs (Navigation)
- Student & Teacher Pages
- Consolidated Schema Tables
- Question Editor & Import
- Web App Dependencies
- Exam Delivery RPCs
- Exam Offline Store & Sync
- Attempts & Grading (schema)
- Attempts & Grading (migration)
- Auth Pages & Login
- Question Bank (schema)
- Question Bank (migration)
- Identity & Org (schema)
- Identity & Org (migration)
- Root Layout & Caching Plan
- Supabase Client & Types
- Middleware & Exam Routing
- Tests & Scheduling (schema)
- Tests & Scheduling (migration)
- Web Proctoring Adapter
- UI Package Dependencies
- App Layouts & Home
- Core SQL Functions (schema)
- Core SQL Functions (migration)
- Exam Runner & Palette
- Exam Session & Answer Sync
- UI Primitives
- Exam Timer & Countdown
- Monorepo Root Config
- Product Decisions & Phases
- Timing Test Script
- Offline Mesh (schema)
- Offline Mesh (migration)
- Graphite Design System
- Regrade Preview Script
- Folder Tree
- Architecture Decisions
- Results & Core Types
- Core Package Config
- Repo Guard Scripts
- Build Progress Log
- Content & RAG (schema)
- Content & RAG (migration)
- Base TS Config
- Attempt Loader
- Web TS Config
- Proctoring Tables (schema)
- Proctoring Tables (migration)
- Turbo Pipeline
- Exam Pre-flight Checks
- Material Upload
- Analytics Views (schema)
- Analytics Views (migration)
- 40-Student Load Test
- Roadmap & Offline Mesh Vision
- Schedule Formatting
- Live Sessions (schema)
- Live Sessions (migration)
- Workspace & Package Rules
- Core TS Config
- UI TS Config
- Enum Case Cast Fix
- RLS Helpers (schema)
- RLS Helpers (migration)
- Discrimination Fix
- App Icon
- Questions Page
- CSV Export

## God Nodes (most connected - your core abstractions)
1. `sb()` - 89 edges
2. `unwrap()` - 78 edges
3. `Button` - 78 edges
4. `cn()` - 75 edges
5. `Placeholder()` - 57 edges
6. `next` - 54 edges
7. `Input` - 51 edges
8. `toastError()` - 47 edges
9. `EmptyState()` - 45 edges
10. `toast()` - 44 edges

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
- **Exam surface hard rules** — _claude_skills_parakh_ui_design_skill_exam_surface, _claude_skills_parakh_ui_design_skill_deadline_passed_state, _claude_skills_parakh_ui_design_skill_palette_states, _claude_skills_parakh_ui_design_skill_preflight, _claude_skills_parakh_ui_design_skill_red_means_destructive_rule [EXTRACTED 1.00]
- **Parakh build phase sequence** — build_plan_phase_0_foundation, build_plan_phase_1_teacher_core, build_plan_phase_2_delivery, build_plan_phase_3_rag_service, build_plan_phase_4_live_quiz, build_plan_phase_5_marketing_landing, build_plan_phase_5_5_entitlements, build_plan_phase_6_ble_mesh [EXTRACTED 1.00]
- **Structural exam integrity guarantees** — schema_readme_answer_keys_separate_table, schema_readme_students_never_read_questions, schema_readme_server_stamped_timers, schema_readme_responses_projection_of_events, schema_readme_preview_attempts_first_class [EXTRACTED 1.00]
- **Page Latency Reduction Plan** — cache_db_suggestions_custom_access_token_hook, cache_db_suggestions_server_prefetch_hydration, cache_db_suggestions_bootstrap_rpc, cache_db_suggestions_longer_staletime, cache_db_suggestions_persist_query_client, cache_db_suggestions_hover_prefetch [EXTRACTED 1.00]
- **Caching Security Guardrails** — cache_db_suggestions_row_level_security, cache_db_suggestions_security_invoker, cache_db_suggestions_no_client_permission_cache, cache_db_suggestions_no_exam_caching [INFERRED 0.85]

## Communities (177 total, 115 thin omitted)

### Community 0 - "Student & Teacher Pages"
Cohesion: 0.06
Nodes (157): DonePage(), StudentClasses(), DashboardView(), Group(), TestCard(), JoinClass(), metadata, StudentHome() (+149 more)

### Community 1 - "Consolidated Schema Tables"
Cohesion: 0.11
Nodes (53): public.ai_feedback, public.attempt_heartbeats, public.attempt_question_states, public.attempt_sync_state, public.attempt_topic_scores, public.attempts, public.class_sections, public.code_submissions (+45 more)

### Community 2 - "Question Editor & Import"
Cohesion: 0.07
Nodes (34): NewQuestion(), Page(), BLOOMS, changeType(), QuestionType, parseAiken(), parseCsv(), parseCsvRows() (+26 more)

### Community 3 - "Web App Dependencies"
Cohesion: 0.04
Nodes (46): dependencies, lucide-react, next, next-themes, @parakh/core, @parakh/ui, qrcode, react (+38 more)

### Community 4 - "Exam Delivery RPCs"
Cohesion: 0.10
Nodes (16): private.recompute_attempt_score(), private.sweep_expired_attempts(), public.get_attempt_paper(), public.get_attempt_result(), public.get_test_preflight(), public.grade_attempt(), public.grade_response_manual(), public.issue_warning() (+8 more)

### Community 5 - "Exam Offline Store & Sync"
Cohesion: 0.08
Nodes (9): Warning, bumpSeq(), ensureSeqAtLeast(), IdbSyncStore, memSeq, seqKey(), tx(), SyncStatus (+1 more)

### Community 6 - "Attempts & Grading (schema)"
Cohesion: 0.13
Nodes (27): attempt_question_states_touch, attempt_sync_state_touch, attempts_live_idx, attempts_single_active, attempts_student_idx, attempts_test_idx, attempts_touch, code_submissions_attempt_idx (+19 more)

### Community 7 - "Attempts & Grading (migration)"
Cohesion: 0.13
Nodes (27): attempt_question_states_touch, attempt_sync_state_touch, attempts_live_idx, attempts_single_active, attempts_student_idx, attempts_test_idx, attempts_touch, code_submissions_attempt_idx (+19 more)

### Community 8 - "Auth Pages & Login"
Cohesion: 0.22
Nodes (20): ForgotPasswordPage(), onSubmit(), LoginForm(), onSubmit(), LoginPage(), metadata, ResetPasswordPage(), onSubmit() (+12 more)

### Community 9 - "Question Bank (schema)"
Cohesion: 0.12
Nodes (23): coding_problems_touch, coding_test_cases_sample_idx, public.coding_problems, public.coding_reference_solutions, public.coding_test_cases, public.question_import_errors, public.question_imports, public.question_keys (+15 more)

### Community 10 - "Question Bank (migration)"
Cohesion: 0.12
Nodes (23): coding_problems_touch, coding_test_cases_sample_idx, public.coding_problems, public.coding_reference_solutions, public.coding_test_cases, public.question_import_errors, public.question_imports, public.question_keys (+15 more)

### Community 11 - "Identity & Org (schema)"
Cohesion: 0.14
Nodes (25): class_sections_course_idx, class_sections_touch, courses_owner_idx, courses_touch, enrollments_student_idx, institutions_touch, on_auth_user_created, profiles_guard_role (+17 more)

### Community 12 - "Identity & Org (migration)"
Cohesion: 0.14
Nodes (25): class_sections_course_idx, class_sections_touch, courses_owner_idx, courses_touch, enrollments_student_idx, institutions_touch, on_auth_user_created, profiles_guard_role (+17 more)

### Community 13 - "Root Layout & Caching Plan"
Cohesion: 0.10
Nodes (17): display, metadata, mono, RootLayout(), sans, viewport, Providers(), Cache/DB Performance Suggestions (+9 more)

### Community 14 - "Supabase Client & Types"
Cohesion: 0.09
Nodes (22): CompositeTypes, Constants, Database, DatabaseWithoutInternals, DefaultSchema, Enums, Json, Tables (+14 more)

### Community 15 - "Middleware & Exam Routing"
Cohesion: 0.15
Nodes (17): config, GET(), ExamLayout(), GET(), metadata, TestsPage(), publicUrl(), getSessionProfile (+9 more)

### Community 16 - "Tests & Scheduling (schema)"
Cohesion: 0.15
Nodes (17): proctoring_profiles_touch, public.can_take_test(), public.owns_test(), public.proctoring_profiles, public.recalc_test_total_marks(), public.test_accommodations, public.test_audiences, public.test_participants (+9 more)

### Community 17 - "Tests & Scheduling (migration)"
Cohesion: 0.15
Nodes (17): proctoring_profiles_touch, public.can_take_test(), public.owns_test(), public.proctoring_profiles, public.recalc_test_total_marks(), public.test_accommodations, public.test_audiences, public.test_participants (+9 more)

### Community 18 - "Web Proctoring Adapter"
Cohesion: 0.10
Nodes (7): WebProctoringAdapter, DEFAULT_PROFILE, ProctorEvent, ProctorEventType, ProctoringAdapter, ProctoringCapabilities, ProctoringProfile

### Community 19 - "UI Package Dependencies"
Cohesion: 0.08
Nodes (24): dependencies, class-variance-authority, clsx, tailwind-merge, devDependencies, react, @types/react, @types/react-dom (+16 more)

### Community 20 - "App Layouts & Home"
Cohesion: 0.20
Nodes (16): Home(), StudentLayout(), TeacherLayout(), SignOutButton(), NAV, StudentHeader(), Account(), NAV (+8 more)

### Community 21 - "Core SQL Functions (schema)"
Cohesion: 0.12
Nodes (7): public.effective_test_window(), public.get_attempt_paper(), public.grade_attempt(), public.ingest_mesh_packet(), public.save_response(), public.start_attempt(), public.submit_attempt()

### Community 22 - "Core SQL Functions (migration)"
Cohesion: 0.12
Nodes (7): public.effective_test_window(), public.get_attempt_paper(), public.grade_attempt(), public.ingest_mesh_packet(), public.save_response(), public.start_attempt(), public.submit_attempt()

### Community 23 - "Exam Runner & Palette"
Cohesion: 0.16
Nodes (15): Palette(), PaletteCell(), PaletteLegend(), QuestionView(), Calm(), Runner(), Screen, SaveStatus() (+7 more)

### Community 24 - "Exam Session & Answer Sync"
Cohesion: 0.16
Nodes (9): useExamSession(), AnswerValue, PaletteState, AnswerSyncQueue, AnswerSyncQueueOptions, backoffMs(), MemorySyncStore, PendingWrite (+1 more)

### Community 25 - "UI Primitives"
Cohesion: 0.15
Nodes (16): ButtonProps, cn(), CardContent(), CardDescription(), CardFooter(), CardHeader(), CardTitle(), Tabs() (+8 more)

### Community 26 - "Exam Timer & Countdown"
Cohesion: 0.16
Nodes (7): TimerDisplay(), useCountdown(), computeSkew(), formatClock(), remainingMs(), serverNow(), timerPhase

### Community 27 - "Monorepo Root Config"
Cohesion: 0.10
Nodes (19): devDependencies, turbo, typescript, typescript, name, packageManager, private, scripts (+11 more)

### Community 28 - "Product Decisions & Phases"
Cohesion: 0.11
Nodes (15): Marketing Landing Surface, Parakh Phase-by-Phase Build Plan, Decision D-02: Student Self-Signup, Teacher Invite, Decision D-04: Fork-on-Edit Questions, Deferred Decisions Log, 12-Minute Demo Script, FastAPI RAG Service, Naming History (Nikash → CodeAssess Pro → Parakh) (+7 more)

### Community 29 - "Timing Test Script"
Cohesion: 0.11
Nodes (13): a2, a3, a4, at(), env, id, me, paper (+5 more)

### Community 30 - "Offline Mesh (schema)"
Cohesion: 0.20
Nodes (14): mesh_batches_test_idx, mesh_link_metrics_batch_idx, mesh_node_snapshots_batch_idx, mesh_packets_attempt_idx, mesh_packets_batch_idx, mesh_packets_rejected_idx, public.exam_server_nodes, public.mesh_batch_reconciliation (+6 more)

### Community 31 - "Offline Mesh (migration)"
Cohesion: 0.20
Nodes (14): mesh_batches_test_idx, mesh_link_metrics_batch_idx, mesh_node_snapshots_batch_idx, mesh_packets_attempt_idx, mesh_packets_batch_idx, mesh_packets_rejected_idx, public.exam_server_nodes, public.mesh_batch_reconciliation (+6 more)

### Community 32 - "Graphite Design System"
Cohesion: 0.15
Nodes (14): Parakh UI Design Skill, Day and Night Themes (next-themes data-theme), Exam Surface ([data-surface="exam"]), Invigilator Monitor & Integrity Reports, Live Quiz Host/Join Surface, Question Palette Five States, Exam Pre-flight, Teacher Console Surface (+6 more)

### Community 33 - "Regrade Preview Script"
Cohesion: 0.12
Nodes (14): a, after, before, env, items, opts, paper, r1 (+6 more)

### Community 34 - "Folder Tree"
Cohesion: 0.24
Nodes (14): FolderTree(), moveFolder(), onDrop(), pathOf(), Props, Row(), TreeCtx, TreeCtxValue (+6 more)

### Community 35 - "Architecture Decisions"
Cohesion: 0.12
Nodes (8): Decision D-07: Keep attempts_single_active, Decision D-10: Embedding Model Locked, Parakhs Supabase Schema README, attempts_single_active Partial Unique Index, Migration File Map 0001–0012, Not Included Deliberately (partitioning, soft deletes), test_questions Deferrable Unique (test_id, position), Who Writes What (anon/authenticated/service_role)

### Community 36 - "Results & Core Types"
Cohesion: 0.17
Nodes (8): AttemptResult, MyTest, PaperQuestion, ResultItem, EMPTY_ANSWER, isAnswered(), normaliseAnswer(), toggleOption()

### Community 37 - "Core Package Config"
Cohesion: 0.12
Nodes (15): devDependencies, typescript, vitest, exports, ./types, typescript, main, name (+7 more)

### Community 38 - "Repo Guard Scripts"
Cohesion: 0.22
Nodes (9): files, files, colours, files, fonts, report(), scan(), SKIP (+1 more)

### Community 39 - "Build Progress Log"
Cohesion: 0.15
Nodes (12): NestJS Core Service, Phase 2 — Delivery, Parakh Build Progress Log, AnswerSyncQueue (sync.ts), Auto-Submit Sweeper (pg_cron), Known Gaps (commit 0013–0015, Supabase CLI), Migration 0016_delivery (holes H5–H8), Migration 0017_enum_case_casts (H9) (+4 more)

### Community 40 - "Content & RAG (schema)"
Cohesion: 0.20
Nodes (8): folders_cycle_check, folders_parent_idx, folders_touch, folders_unique_child_name, folders_unique_root_name, ingestion_jobs_touch, materials_touch, public.folders

### Community 41 - "Content & RAG (migration)"
Cohesion: 0.20
Nodes (8): folders_cycle_check, folders_parent_idx, folders_touch, folders_unique_child_name, folders_unique_root_name, ingestion_jobs_touch, materials_touch, public.folders

### Community 42 - "Base TS Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution, noEmit (+5 more)

### Community 43 - "Attempt Loader"
Cohesion: 0.21
Nodes (9): AttemptLoader(), metadata, Page(), Paper, errorCode(), ErrorKind, isDeadlinePassed(), MAP (+1 more)

### Community 44 - "Web TS Config"
Cohesion: 0.15
Nodes (12): compilerOptions, allowJs, incremental, jsx, lib, noUncheckedIndexedAccess, paths, plugins (+4 more)

### Community 45 - "Proctoring Tables (schema)"
Cohesion: 0.29
Nodes (9): attempt_heartbeats_stale_idx, proctor_events_attempt_idx, proctor_events_severity_idx, proctor_warnings_attempt_idx, public.attempt_heartbeats, public.integrity_reports, public.invigilator_monitor, public.proctor_events (+1 more)

### Community 46 - "Proctoring Tables (migration)"
Cohesion: 0.29
Nodes (9): attempt_heartbeats_stale_idx, proctor_events_attempt_idx, proctor_events_severity_idx, proctor_warnings_attempt_idx, public.attempt_heartbeats, public.integrity_reports, public.invigilator_monitor, public.proctor_events (+1 more)

### Community 47 - "Turbo Pipeline"
Cohesion: 0.15
Nodes (12): dependsOn, outputs, cache, persistent, $schema, tasks, build, dev (+4 more)

### Community 48 - "Exam Pre-flight Checks"
Cohesion: 0.29
Nodes (9): metadata, Page(), BLOCKED, Check, deviceId(), Preflight(), Shell(), storageAvailable() (+1 more)

### Community 49 - "Material Upload"
Cohesion: 0.27
Nodes (10): UploadDialog(), add(), start(), ACCEPT, checkFile(), MAX_BYTES, safeName(), sha256() (+2 more)

### Community 50 - "Analytics Views (schema)"
Cohesion: 0.25
Nodes (4): public.question_performance, public.student_progress, public.student_topic_mastery, public.test_analytics

### Community 51 - "Analytics Views (migration)"
Cohesion: 0.25
Nodes (4): public.question_performance, public.student_progress, public.student_topic_mastery, public.test_analytics

### Community 52 - "40-Student Load Test"
Cohesion: 0.22
Nodes (8): bad, env, N, ok, sessions, signIn(), sleep(), started

### Community 53 - "Roadmap & Offline Mesh Vision"
Cohesion: 0.22
Nodes (8): Review Queue Screen, Phase 3 — RAG Service, Phase 6 — BLE Mesh, Parakh README, Offline Exams over BLE Mesh, Current State Table, Exam Delivery Like a Real Exam, Grounded Question Generation

### Community 54 - "Schedule Formatting"
Cohesion: 0.42
Nodes (8): at(), describeSchedule(), fmtDay(), fmtTime(), mins(), sameDay(), ScheduleFields, ScheduleOptions

### Community 55 - "Live Sessions (schema)"
Cohesion: 0.31
Nodes (4): live_sessions_active_idx, live_sessions_host_idx, live_sessions_touch, public.live_sessions

### Community 56 - "Live Sessions (migration)"
Cohesion: 0.31
Nodes (4): live_sessions_active_idx, live_sessions_host_idx, live_sessions_touch, public.live_sessions

### Community 57 - "Workspace & Package Rules"
Cohesion: 0.25
Nodes (6): packages/ui Primitives, pnpm Workspace Config, apps/* workspace packages, packages/* workspace packages, CI Guard Scripts (check-secrets, check-core-globals, check-tokens), Tech Stack

### Community 58 - "Core TS Config"
Cohesion: 0.29
Nodes (6): compilerOptions, lib, types, extends, include, ../../tsconfig.base.json

### Community 59 - "UI TS Config"
Cohesion: 0.29
Nodes (6): compilerOptions, jsx, lib, extends, include, ../../tsconfig.base.json

### Community 61 - "RLS Helpers (schema)"
Cohesion: 0.47
Nodes (3): public.can_see_results(), public.owns_attempt(), public.teaches_attempt()

### Community 62 - "RLS Helpers (migration)"
Cohesion: 0.47
Nodes (3): public.can_see_results(), public.owns_attempt(), public.teaches_attempt()

## Ambiguous Edges - Review These
- `idb-store.ts` → `Exam Runner Offline Storage`  [AMBIGUOUS]
  cache-db suggestions.txt · relation: shares_data_with
- `Parakh Phase-by-Phase Build Plan` → `Parakh README`  [AMBIGUOUS]
  redme.md · relation: references
- `Parakh Build Progress Log` → `Current State Table`  [AMBIGUOUS]
  redme.md · relation: conceptually_related_to
- `Migration 0018_discrimination_fix` → `Preview Attempts First-Class (is_preview)`  [AMBIGUOUS]
  progress.md · relation: conceptually_related_to

## Knowledge Gaps
- **50 isolated node(s):** `@parakh/core`, `@parakh/ui`, `qrcode`, `react`, `react-dom` (+45 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 572 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **115 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `Middleware & Exam Routing` to `Student & Teacher Pages`, `Questions Page`, `Question Editor & Import`, `Web App Dependencies`, `Results & Core Types`, `Auth Pages & Login`, `Attempt Loader`, `Root Layout & Caching Plan`, `Supabase Client & Types`, `Exam Pre-flight Checks`, `App Layouts & Home`, `Exam Runner & Palette`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **What connects `@parakh/core`, `@parakh/ui`, `qrcode` to the rest of the system?**
  _50 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Student & Teacher Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.056550467076782865 - nodes in this community are weakly interconnected._
- **Why does `@supabase/supabase-js` connect `Middleware & Exam Routing` to `Regrade Preview Script`, `Web App Dependencies`, `40-Student Load Test`, `Timing Test Script`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Should `Consolidated Schema Tables` be split into smaller, more focused modules?**
  _Cohesion score 0.11168831168831168 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `idb-store.ts` and `Exam Runner Offline Storage`?**
  _Edge tagged AMBIGUOUS (relation: shares_data_with) - confidence is low._
- **What is the exact relationship between `Parakh Phase-by-Phase Build Plan` and `Parakh README`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._