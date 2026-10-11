'use client';
import { useMutation } from '@tanstack/react-query';
import { BarChart3, Eye } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use } from 'react';
import { buttonVariants, Button, EmptyState, PageHeader, Placeholder, Tabs } from '@parakh/ui';
import { AudienceTab } from '@/components/tests/audience-tab';
import { PaperTab } from '@/components/tests/paper-tab';
import { PublishTab } from '@/components/tests/publish-tab';
import { SettingsTab } from '@/components/tests/settings-tab';
import { StatusBadge, testPhase } from '@/components/tests/status';
import { useTest } from '@/components/tests/use-test';
import { sb, toastError, unwrap } from '@/lib/db';

type Tab = 'paper' | 'settings' | 'audience' | 'publish';

function Builder({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'paper';
  const test = useTest(id);
  const preview = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('start_attempt', { p_test_id: id, p_preview: true })) as unknown as { id: string },
    onSuccess: (a) => router.push(`/exam/attempt/${a.id}`),
    onError: (e) => toastError(e, "Couldn't start the preview"),
  });

  if (test.isPending) return <Placeholder className="h-[36rem]" />;
  if (!test.data) return <EmptyState title="Test not found">It may have been deleted. <Link href="/teacher/tests" className="underline">Back to tests</Link></EmptyState>;
  const t = test.data;

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/teacher/tests" className="hover:underline">Tests</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{t.title} <StatusBadge phase={testPhase(t)} /></span>}
        actions={<>
          <Button variant="outline" onClick={() => preview.mutate()} disabled={preview.isPending}><Eye aria-hidden /> Preview as student</Button>
          {t.status !== 'draft' ? <Link href={`/teacher/tests/${id}/results`} className={buttonVariants()}><BarChart3 aria-hidden /> Results</Link> : null}
        </>}
      />
      <Tabs<Tab>
        className="mb-6"
        value={tab}
        onChange={(v) => router.replace(`/teacher/tests/${id}?tab=${v}`, { scroll: false })}
        items={[
          { value: 'paper', label: 'Paper' },
          { value: 'settings', label: 'Settings' },
          { value: 'audience', label: 'Who can take it' },
          { value: 'publish', label: t.status === 'draft' ? 'Publish' : 'Published' },
        ]}
      />
      {tab === 'paper' ? <PaperTab test={t} /> : tab === 'settings' ? <SettingsTab key={t.updated_at} test={t} /> : tab === 'audience' ? <AudienceTab test={t} /> : <PublishTab test={t} />}
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><Builder id={id} /></Suspense>;
}
