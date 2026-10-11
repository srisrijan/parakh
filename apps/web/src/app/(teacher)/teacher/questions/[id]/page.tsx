'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { use } from 'react';
import type { QuestionDraft } from '@parakh/core';
import { EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { QuestionEditor } from '@/components/questions/question-editor';
import { sb } from '@/lib/db';

export default function EditQuestion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useQuery({
    queryKey: ['question', id],
    queryFn: async () => {
      const { data, error } = await sb().from('questions')
        .select('id, type, stem, difficulty, bloom, topic, subtopic, tags, default_marks, default_negative, explanation, folder_id, course_id, version, is_latest, question_options(id, content, position), question_keys(correct_option_ids, accepted_answers, case_sensitive, trim_whitespace, regex_pattern, numeric_value, numeric_tolerance), test_questions(tests(title, status))')
        .eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (q.isPending) return <Placeholder className="h-[32rem]" />;
  if (!q.data) return <EmptyState title="Question not found">It may have been archived. <Link href="/teacher/questions" className="underline">Back to the bank</Link></EmptyState>;

  const d = q.data;
  const opts = [...(d.question_options ?? [])].sort((a, b) => a.position - b.position);
  const key = Array.isArray(d.question_keys) ? d.question_keys[0] : d.question_keys;
  const draft: QuestionDraft = {
    type: d.type, stem: d.stem, difficulty: d.difficulty, bloom: d.bloom, topic: d.topic, subtopic: d.subtopic, tags: d.tags,
    default_marks: Number(d.default_marks), default_negative: Number(d.default_negative), explanation: d.explanation,
    folder_id: d.folder_id, course_id: d.course_id,
    options: opts.map((o) => ({ content: o.content })),
    key: {
      correct: opts.map((o, i) => (key?.correct_option_ids?.includes(o.id) ? i : -1)).filter((i) => i >= 0),
      accepted_answers: key?.accepted_answers ?? [], case_sensitive: key?.case_sensitive ?? false, trim_whitespace: key?.trim_whitespace ?? true,
      regex_pattern: key?.regex_pattern ?? null, numeric_value: key?.numeric_value == null ? null : Number(key.numeric_value), numeric_tolerance: Number(key?.numeric_tolerance ?? 0),
    },
  };
  const usedIn = (d.test_questions ?? []).map((tq: { tests: { title: string; status: string } | null }) => tq.tests).filter(Boolean) as { title: string; status: string }[];
  return (
    <>
      <PageHeader title="Edit question" eyebrow={<>Question bank{d.version > 1 ? ` · version ${d.version}` : ''}</>} />
      {!d.is_latest ? <p className="mb-4 text-sm">This is an old version kept for a published paper. Edit the latest version from the bank instead.</p> : null}
      <QuestionEditor key={d.id} initial={draft} questionId={d.id} version={d.version} usedIn={usedIn} />
    </>
  );
}
