'use client';
import { useQuery } from '@tanstack/react-query';
import type { QuestionType } from '@parakh/core';
import { sb, TEST_COLUMNS, unwrap } from '@/lib/db';

export type TestFull = {
  id: string; owner_id: string; institution_id: string | null; course_id: string | null; title: string; description: string | null; instructions: string | null;
  status: 'draft' | 'published' | 'archived'; duration_seconds: number | null; opens_at: string | null; closes_at: string | null;
  late_entry_cutoff_sec: number; submit_grace_sec: number; allow_free_navigation: boolean; show_palette: boolean; allow_mark_for_review: boolean;
  shuffle_questions: boolean; shuffle_options: boolean; questions_per_page: number; max_attempts: number; total_marks: number; passing_marks: number | null;
  negative_marking: boolean; require_password: boolean; access_scope: 'assigned' | 'institution' | 'link' | 'public';
  results_visibility: 'immediate' | 'after_close' | 'manual' | 'never'; show_correct_answers: boolean; show_explanations: boolean;
  proctoring_profile_id: string | null; published_at: string | null; updated_at: string;
};

export type TQ = {
  id: string; position: number; marks: number; negative_marks: number; section_id: string | null; question_id: string;
  questions: { stem: string; type: QuestionType; topic: string | null; difficulty: string; version: number } | null;
};
export type Section = { id: string; title: string; instructions: string | null; position: number };

export function useTest(id: string) {
  return useQuery({
    queryKey: ['test', id],
    queryFn: async () => unwrap(await sb().from('tests').select(TEST_COLUMNS).eq('id', id).maybeSingle()) as unknown as TestFull | null,
  });
}

export function usePaper(id: string) {
  return useQuery({
    queryKey: ['test', id, 'paper'],
    queryFn: async () => {
      const [tq, sec] = await Promise.all([
        sb().from('test_questions').select('id, position, marks, negative_marks, section_id, question_id, questions(stem, type, topic, difficulty, version)').eq('test_id', id).order('position'),
        sb().from('test_sections').select('id, title, instructions, position').eq('test_id', id).order('position'),
      ]);
      return { questions: unwrap(tq) as unknown as TQ[], sections: unwrap(sec) as Section[] };
    },
  });
}
