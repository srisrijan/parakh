import type { PaletteState, ProctoringProfile, QuestionType } from '@parakh/core';

export type PaperQuestion = {
  test_question_id: string; question_id: string; type: QuestionType; stem: string; stem_format: string | null;
  media: unknown; marks: number; negative_marks: number; section_id: string | null;
  options: { id: string; label: string | null; content: string; media_url: string | null }[];
};

export type Paper = {
  attempt_id: string; attempt_number: number; status: string; is_preview: boolean;
  server_now: string; server_started_at: string; server_deadline_at: string | null; max_seq: number;
  test: { id: string; title: string; instructions: string | null; allow_free_navigation: boolean; show_palette: boolean; allow_mark_for_review: boolean; questions_per_page: number; submit_grace_sec: number; negative_marking: boolean; total_marks: number };
  proctoring: (ProctoringProfile & { warnings_before_submit: number }) | null;
  sections: { id: string; title: string; instructions: string | null }[];
  questions: PaperQuestion[];
  responses: { test_question_id: string; selected_option_ids: string[]; answer_text: string | null; numeric_answer: number | null; client_seq: number }[];
  states: Record<string, PaletteState>;
};

export type Preflight = {
  test_id: string; title: string; description: string | null; instructions: string | null; status: string; is_owner: boolean;
  duration_seconds: number | null; base_duration_seconds: number | null; opens_at: string | null; closes_at: string | null;
  question_count: number; total_marks: number; negative_marking: boolean; max_attempts: number; attempts_used: number;
  in_progress_attempt_id: string | null; requires_password: boolean; allow_free_navigation: boolean; results_visibility: string;
  proctoring: { require_fullscreen: boolean; block_copy_paste: boolean; max_tab_switches: number } | null;
  blocked_reason: string | null; server_now: string;
};

export type MyTest = {
  test_id: string; title: string; description: string | null; duration_seconds: number | null; opens_at: string | null; closes_at: string | null;
  max_attempts: number; course_name: string | null; question_count: number; total_marks: number; attempts_used: number;
  in_progress_attempt_id: string | null; phase: 'open' | 'upcoming' | 'closed';
  attempts: { attempt_id: string; attempt_number: number; status: string; submitted_at: string; results_visible: boolean; score: number | null; max_score: number | null; percentage: number | null }[] | null;
};

export type ResultItem = {
  test_question_id: string; type: QuestionType; stem: string; topic: string | null;
  options: { id: string; label: string | null; content: string }[];
  answer: { selected_option_ids: string[]; answer_text: string | null; numeric_answer: number | null };
  awarded: number | null; max: number; is_correct: boolean | null; grade_status: string | null; feedback: string | null;
  key: { correct_option_ids: string[]; accepted_answers: string[]; numeric_value: number | null; numeric_tolerance: number | null } | null;
  explanation: string | null;
};

export type AttemptResult =
  | { visible: false; reason: 'NOT_SUBMITTED' | 'AFTER_CLOSE' | 'MANUAL' | 'NEVER'; status: string; title: string; test_id: string; submitted_at?: string; closes_at?: string | null }
  | {
      visible: true; test_id: string; title: string; attempt_id: string; attempt_number: number; is_preview: boolean; status: string; submitted_at: string;
      time_spent_seconds: number; score: number; max_score: number; percentage: number; passing_marks: number | null; grading_status: string;
      shows_correct_answers: boolean; shows_explanations: boolean;
      topics: { topic: string; correct: number; total: number; marks: number; possible: number }[];
      items: ResultItem[];
    };
