'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { blankDraft, EDITABLE_TYPES, type QuestionType } from '@parakh/core';
import { PageHeader } from '@parakh/ui';
import { QuestionEditor } from '@/components/questions/question-editor';

function NewQuestion() {
  const p = useSearchParams();
  const t = p.get('type') as QuestionType | null;
  const type = t && EDITABLE_TYPES.includes(t) ? t : 'mcq_single';
  return (
    <>
      <PageHeader title="New question" eyebrow="Question bank" />
      <QuestionEditor key={p.toString()} initial={{ ...blankDraft(type), difficulty: 'medium', folder_id: p.get('folder') }} />
    </>
  );
}
export default function Page() {
  return <Suspense><NewQuestion /></Suspense>;
}
