'use client';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, ClipboardList, FileUp, PenLine, Plus } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants, EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { StatusBadge, testPhase } from '@/components/tests/status';
import { sb, TEST_COLUMNS, unwrap } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';

export function OverviewView() {
  const stats = useQuery({
    queryKey: ['overview'],
    queryFn: async () => {
      const [q, t, g, a] = await Promise.all([
        sb().from('questions').select('id', { count: 'exact', head: true }).eq('is_active', true).eq('is_latest', true),
        sb().from('tests').select(TEST_COLUMNS).order('updated_at', { ascending: false }).limit(6),
        sb().from('manual_grading_queue').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        sb().from('test_analytics').select('test_id, submissions, in_progress, avg_percentage'),
      ]);
      return {
        questions: q.count ?? 0,
        tests: unwrap(t) as unknown as { id: string; title: string; status: string; opens_at: string | null; closes_at: string | null; updated_at: string }[],
        toGrade: g.count ?? 0,
        analytics: new Map((unwrap(a) ?? []).map((r) => [r.test_id!, r])),
        live: (unwrap(a) ?? []).reduce((s, r) => s + Number(r.in_progress ?? 0), 0),
      };
    },
    refetchInterval: 30_000,
  });

  return (
    <>
      <PageHeader title="Overview" description="Your tests, questions and marking at a glance."
        actions={<Link href="/teacher/tests?new=1" className={buttonVariants()}><Plus aria-hidden /> New test</Link>} />
      {stats.isPending ? <Placeholder className="h-28" /> : (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
          {[
            { label: 'Questions in the bank', value: stats.data!.questions, href: '/teacher/questions' },
            { label: 'Tests', value: stats.data!.tests.length ? stats.data!.analytics.size : 0, href: '/teacher/tests' },
            { label: 'Answers to mark by hand', value: stats.data!.toGrade, href: '/teacher/tests' },
            { label: 'Students sitting a test now', value: stats.data!.live, href: '/teacher/tests' },
          ].map((s) => (
            <Link key={s.label} href={s.href} className="bg-card p-5 hover:bg-accent/40">
              <dt className="text-sm text-muted-foreground">{s.label}</dt>
              <dd className="font-display mt-1 text-4xl font-normal tabular-nums">{s.value}</dd>
            </Link>
          ))}
        </dl>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6">
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-medium">Recent tests</h2>
            <Link href="/teacher/tests" className="text-sm text-muted-foreground hover:text-foreground">All tests <ArrowRight className="inline size-3.5" aria-hidden /></Link>
          </div>
          {stats.isPending ? <Placeholder className="h-48" /> : !stats.data!.tests.length ? (
            <EmptyState icon={<ClipboardList />} title="No tests yet"
              action={<Link href="/teacher/tests?new=1" className={buttonVariants()}><Plus aria-hidden /> New test</Link>}>
              Start a draft, then add questions from your bank. Nothing reaches students until you publish.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {stats.data!.tests.map((t) => {
                const a = stats.data!.analytics.get(t.id);
                return (
                  <li key={t.id}>
                    <Link href={t.status === 'draft' ? `/teacher/tests/${t.id}` : `/teacher/tests/${t.id}/results`} className="flex items-start gap-3 px-4 py-3 hover:bg-accent/40 sm:items-center">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t.title}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          Updated {fmtDateTime(t.updated_at)}
                          {t.status !== 'draft' ? <span className="sm:hidden"> · {a?.submissions ?? 0} submitted</span> : null}
                        </span>
                      </span>
                      {t.status !== 'draft' ? <span className="hidden text-sm text-muted-foreground tabular-nums sm:inline">{a?.submissions ?? 0} submitted{a?.avg_percentage != null ? ` · avg ${Math.round(Number(a.avg_percentage))}%` : ''}</span> : null}
                      <StatusBadge phase={testPhase(t)} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <aside className="space-y-2">
          <h2 className="font-display mb-3 text-xl font-medium">Quick start</h2>
          {[
            { href: '/teacher/questions/new', label: 'Write a question', Icon: PenLine },
            { href: '/teacher/questions/import', label: 'Import Aiken, GIFT or CSV', Icon: FileUp },
            { href: '/teacher/library', label: 'Upload course material', Icon: BookOpen },
            { href: '/teacher/tests?new=1', label: 'Assemble a test', Icon: ClipboardList },
          ].map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="flex h-11 items-center gap-3 rounded-md border bg-card px-3 text-sm hover:bg-accent">
              <Icon className="size-4 text-muted-foreground" aria-hidden /> {label}
            </Link>
          ))}
        </aside>
      </div>
    </>
  );
}
