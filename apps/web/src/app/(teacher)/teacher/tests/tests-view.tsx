'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, Dialog, EmptyState, Field, Input, PageHeader, Placeholder, Select, Table, TBody, Td, Th, THead, Tr } from '@parakh/ui';
import { currentUserId, sb, TEST_COLUMNS, toastError, unwrap } from '@/lib/db';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { StatusBadge, testPhase } from '@/components/tests/status';

type TestRow = { id: string; title: string; status: 'draft' | 'published' | 'archived'; total_marks: number; opens_at: string | null; closes_at: string | null; duration_seconds: number | null; updated_at: string; course_id: string | null; test_questions: { count: number }[] };

export function TestsView() {
  const params = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');
  const [filter, setFilter] = useState<'all' | 'draft' | 'published'>('all');

  const tests = useQuery({
    queryKey: ['tests', 'list'],
    queryFn: async () => unwrap(await sb().from('tests').select(`${TEST_COLUMNS}, test_questions(count)`).order('updated_at', { ascending: false })) as unknown as TestRow[],
  });
  const counts = useQuery({
    queryKey: ['tests', 'attempt-counts'],
    queryFn: async () => {
      const rows = unwrap(await sb().from('test_analytics').select('test_id, submissions, in_progress'));
      return new Map((rows ?? []).map((r) => [r.test_id!, r]));
    },
  });

  const list = (tests.data ?? []).filter((t) => filter === 'all' || t.status === filter);
  return (
    <>
      <PageHeader title="Tests" description="Assemble papers from the bank, schedule them, and publish." actions={<Button onClick={() => setOpen(true)}><Plus aria-hidden /> New test</Button>} />
      <div className="mb-3 flex gap-1" role="tablist">
        {(['all', 'draft', 'published'] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} type="button"
            className={`h-9 cursor-pointer rounded-md px-3 text-sm ${filter === f ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground'}`}>
            {f === 'all' ? 'All' : f === 'draft' ? 'Drafts' : 'Published'}
          </button>
        ))}
      </div>
      {tests.isPending ? <Placeholder className="h-72" /> : tests.isError ? (
        <EmptyState title="Couldn't load tests">Check your connection and reload.</EmptyState>
      ) : !tests.data.length ? (
        <EmptyState icon={<ClipboardList />} title="Create your first test" action={<Button onClick={() => setOpen(true)}><Plus aria-hidden /> New test</Button>}>
          Start a draft, add questions from your bank, set the window and duration, then publish to a class.
        </EmptyState>
      ) : !list.length ? (
        <EmptyState title={filter === 'draft' ? 'No drafts' : 'Nothing published yet'}>Switch to “All” to see every test.</EmptyState>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <THead><Tr><Th>Test</Th><Th>Status</Th><Th className="text-right">Questions</Th><Th className="text-right">Marks</Th><Th>Window</Th><Th className="text-right">Submitted</Th></Tr></THead>
            <TBody>
              {list.map((t) => {
                const c = counts.data?.get(t.id);
                return (
                  <Tr key={t.id} className="hover:bg-accent/40">
                    <Td><Link href={`/teacher/tests/${t.id}`} className="font-medium hover:underline">{t.title}</Link></Td>
                    <Td><StatusBadge status={t.status} phase={testPhase(t)} /></Td>
                    <Td className="text-right tabular-nums">{t.test_questions[0]?.count ?? 0}</Td>
                    <Td className="text-right font-mono tabular-nums">{fmtNum(t.total_marks)}</Td>
                    <Td className="whitespace-nowrap text-muted-foreground">{t.opens_at || t.closes_at ? `${fmtDateTime(t.opens_at)} – ${fmtDateTime(t.closes_at)}` : 'Always open'}</Td>
                    <Td className="text-right tabular-nums">
                      {t.status === 'draft' ? '—' : <Link className="hover:underline" href={`/teacher/tests/${t.id}/results`}>{c?.submissions ?? 0}{c?.in_progress ? <span className="text-muted-foreground"> · {c.in_progress} live</span> : null}</Link>}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </div>
      )}
      <NewTestDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NewTestDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const courses = useQuery({ queryKey: ['courses-min'], queryFn: async () => unwrap(await sb().from('courses').select('id, code, name').order('name')) });
  const create = useMutation({
    mutationFn: async (v: { title: string; course_id: string | null; minutes: number | null }) => {
      const uid = await currentUserId();
      const { data: me } = await sb().from('profiles').select('institution_id').eq('id', uid).single();
      const id = crypto.randomUUID();
      // insert without .select(): RLS on RETURNING is satisfied by tests_owner_read_self, but keep it lean.
      unwrap(await sb().from('tests').insert({ id, owner_id: uid, institution_id: me?.institution_id ?? null, title: v.title, course_id: v.course_id, duration_seconds: v.minutes ? v.minutes * 60 : null }));
      return id;
    },
    onSuccess: (id) => router.push(`/teacher/tests/${id}`),
    onError: (e) => toastError(e),
  });
  return (
    <Dialog open={open} onClose={onClose} title="New test" description="You can change all of this before publishing."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="new-test" disabled={create.isPending}>Create draft</Button></>}>
      <form id="new-test" className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const m = Number(fd.get('minutes'));
        create.mutate({ title: String(fd.get('title')).trim(), course_id: (fd.get('course') as string) || null, minutes: m > 0 ? m : null });
      }}>
        <Field label="Title" htmlFor="ttitle"><Input id="ttitle" name="title" required placeholder="Unit 3 — Memory management" autoFocus /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Course" htmlFor="tcourse">
            <Select id="tcourse" name="course" defaultValue="">
              <option value="">No course</option>
              {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Duration (minutes)" htmlFor="tmin"><Input id="tmin" name="minutes" type="number" min={1} defaultValue={30} className="font-mono" /></Field>
        </div>
      </form>
    </Dialog>
  );
}
