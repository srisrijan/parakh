'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, CircleDot, Rocket, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Dialog, Notice, Placeholder, toast } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import type { TestFull } from './use-test';

type Problem = { code: string; blocking: boolean; message: string };

export function PublishTab({ test }: { test: TestFull }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const problems = useQuery({
    queryKey: ['test', test.id, 'problems'],
    enabled: test.status === 'draft',
    queryFn: async () => unwrap(await sb().rpc('test_publish_problems', { p_test_id: test.id })) as unknown as Problem[],
  });
  const publish = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('publish_test', { p_test_id: test.id })) as unknown as { published: boolean; problems: Problem[] },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['test', test.id] });
      qc.invalidateQueries({ queryKey: ['tests'] });
      setConfirm(false);
      if (r.published) toast('Test published', { description: 'Assigned students can see it now.' });
      else toast('Not published yet', { description: 'Fix the items marked “must fix” first.' });
    },
    onError: (e) => toastError(e),
  });
  const unpublish = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('unpublish_test', { p_test_id: test.id })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['test', test.id] }); qc.invalidateQueries({ queryKey: ['tests'] }); toast('Back to draft'); },
    onError: (e) => toastError(e),
  });

  if (test.status !== 'draft') {
    return (
      <div className="max-w-2xl space-y-4">
        <Notice tone="strong" icon={<CheckCircle2 />}>
          <p className="font-medium">Published {fmtDateTime(test.published_at)}</p>
          <p className="mt-0.5 text-muted-foreground">Students in the audience can see and start it within its window.</p>
        </Notice>
        <Card className="p-4">
          <h3 className="text-sm font-medium">Unpublish</h3>
          <p className="mt-1 text-sm text-muted-foreground">Returns the test to draft so you can change the paper. Only possible while no student has started an attempt.</p>
          <Button className="mt-3" variant="outline" onClick={() => unpublish.mutate()} disabled={unpublish.isPending}><Undo2 aria-hidden /> Unpublish test</Button>
        </Card>
      </div>
    );
  }

  const list = problems.data ?? [];
  const blocking = list.filter((p) => p.blocking);
  return (
    <div className="max-w-2xl space-y-4">
      <h3 className="font-display text-lg font-medium">Before you publish</h3>
      {problems.isPending ? <Placeholder className="h-32" /> : (
        <ul className="divide-y rounded-lg border bg-card">
          {list.length === 0 ? (
            <li className="flex items-center gap-3 px-4 py-3 text-sm"><CheckCircle2 className="size-4" aria-hidden /> Everything checks out.</li>
          ) : list.map((p) => (
            <li key={p.code} className="flex items-start gap-3 px-4 py-3 text-sm">
              {p.blocking ? <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleDot className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="flex-1">{p.message}</span>
              <span className={p.blocking ? 'text-xs font-semibold' : 'text-xs text-muted-foreground'}>{p.blocking ? 'Must fix' : 'Check'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3">
        <Button size="lg" disabled={problems.isPending || blocking.length > 0} onClick={() => setConfirm(true)}><Rocket aria-hidden /> Publish test</Button>
        <Button variant="ghost" onClick={() => problems.refetch()}>Check again</Button>
      </div>
      {blocking.length ? <p className="text-sm text-muted-foreground">{blocking.length} item{blocking.length === 1 ? '' : 's'} must be fixed before publishing.</p> : null}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Publish this test?"
        description="Once a student starts it, the paper is locked for good. You can still move the closing time and change how results are shown."
        footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Not yet</Button><Button onClick={() => publish.mutate()} disabled={publish.isPending}>Publish test</Button></>} />
    </div>
  );
}
