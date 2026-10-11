'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use } from 'react';
import { buttonVariants, EmptyState, PageHeader, Placeholder, Tabs } from '@parakh/ui';
import { GradebookTab } from '@/components/results/gradebook-tab';
import { MarkingTab } from '@/components/results/marking-tab';
import { MonitorTab } from '@/components/results/monitor-tab';
import { QuestionsTab } from '@/components/results/questions-tab';
import { SummaryTab } from '@/components/results/summary-tab';
import { StatusBadge, testPhase } from '@/components/tests/status';
import { useTest } from '@/components/tests/use-test';

type Tab = 'summary' | 'questions' | 'gradebook' | 'marking' | 'live';

function Results({ id }: { id: string }) {
  const router = useRouter();
  const tab = (useSearchParams().get('tab') as Tab) || 'summary';
  const test = useTest(id);
  if (test.isPending) return <Placeholder className="h-96" />;
  if (!test.data) return <EmptyState title="Test not found" />;
  const t = test.data;
  return (
    <>
      <PageHeader eyebrow={<Link href="/teacher/tests" className="hover:underline">Tests</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{t.title} <StatusBadge phase={testPhase(t)} /></span>}
        actions={<Link href={`/teacher/tests/${id}`} className={buttonVariants({ variant: 'outline' })}>Paper and settings</Link>} />
      <Tabs<Tab> className="mb-6" value={tab} onChange={(v) => router.replace(`/teacher/tests/${id}/results?tab=${v}`, { scroll: false })}
        items={[{ value: 'summary', label: 'Summary' }, { value: 'questions', label: 'Questions' }, { value: 'gradebook', label: 'Gradebook' }, { value: 'marking', label: 'Marking' }, { value: 'live', label: 'Live' }]} />
      {tab === 'summary' ? <SummaryTab testId={id} /> : tab === 'questions' ? <QuestionsTab testId={id} /> : tab === 'gradebook' ? <GradebookTab testId={id} title={t.title} /> : tab === 'marking' ? <MarkingTab testId={id} /> : <MonitorTab testId={id} />}
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><Results id={id} /></Suspense>;
}
