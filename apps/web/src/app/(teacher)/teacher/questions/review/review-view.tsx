'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ExternalLink, Inbox, Pencil, RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TYPE_LABEL, type QuestionType } from '@parakh/core';
import {
  Badge, Button, buttonVariants, Checkbox, cn, Dialog, EmptyState, Notice, PageHeader, Placeholder, Select, Spinner, Tabs, toast,
} from '@parakh/ui';
import { QuestionPreview, type PreviewQuestion } from '@/components/rag/question-preview';
import { sb, toastError, unwrap } from '@/lib/db';
import { pageLabel, streamGenerate } from '@/lib/rag';
import { findQuote } from './highlight';

type Status = 'draft' | 'needs_review';
type Meta = {
  source_quote?: string;
  best_chunk_id?: string;
  source_pages?: string | null;
  grounding?: { ok: boolean; similarity: number; quote_ratio: number; reasons: string[] };
  model?: string;
};
type Item = {
  id: string; type: string; stem: string; difficulty: string; bloom: string | null; topic: string | null; explanation: string | null;
  review_status: Status; material_id: string | null; generation_run_id: string | null; grounding_chunk_ids: string[] | null;
  created_at: string; meta: Meta; material: { title: string; storage_path: string | null; source_type: string } | null;
  preview: PreviewQuestion;
};
type Chunk = { id: string; content: string; page_from: number | null; page_to: number | null; section_heading: string | null; chunk_index: number };
type Filter = 'all' | 'needs_review' | 'draft';

const DIFF_LABEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const QUEUE_SELECT =
  'id, type, stem, difficulty, bloom, topic, explanation, review_status, material_id, generation_run_id, grounding_chunk_ids, ai_meta, created_at, ' +
  'question_options(id, content, position), question_keys(correct_option_ids, accepted_answers, numeric_value, numeric_tolerance), materials(title, storage_path, source_type)';

/* eslint-disable @typescript-eslint/no-explicit-any -- PostgREST embeds are loosely typed */
function toItem(r: any): Item {
  const opts = [...(r.question_options ?? [])].sort((a: any, b: any) => a.position - b.position);
  const key = Array.isArray(r.question_keys) ? r.question_keys[0] : r.question_keys;
  const correct: string[] = key?.correct_option_ids ?? [];
  return {
    ...r,
    meta: (r.ai_meta ?? {}) as Meta,
    material: Array.isArray(r.materials) ? r.materials[0] ?? null : r.materials ?? null,
    preview: {
      type: r.type, stem: r.stem, explanation: r.explanation,
      options: opts.map((o: any) => ({ content: o.content, correct: correct.includes(o.id) })),
      accepted_answers: key?.accepted_answers ?? null,
      numeric_value: key?.numeric_value == null ? null : Number(key.numeric_value),
      numeric_tolerance: key?.numeric_tolerance == null ? null : Number(key.numeric_tolerance),
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function ReviewView() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const run = params.get('run');
  const [filter, setFilter] = useState<Filter>('all');
  const [material, setMaterial] = useState('');
  const [currentId, setCurrentId] = useState<string | null>(params.get('q'));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [undo, setUndo] = useState<{ label: string; prev: { id: string; status: Status }[] } | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);

  const queue = useQuery({
    queryKey: ['review-queue', { run }],
    queryFn: async () => {
      let q = sb().from('questions').select(QUEUE_SELECT)
        .eq('source', 'ai_generated').eq('is_active', false).eq('is_latest', true).in('review_status', ['draft', 'needs_review'])
        .order('created_at', { ascending: true }).limit(500);
      if (run) q = q.eq('generation_run_id', run);
      return (unwrap(await q) ?? []).map(toItem);
    },
  });

  const all = queue.data ?? [];
  const materials = useMemo(() => {
    const m = new Map<string, string>();
    all.forEach((i) => { if (i.material_id) m.set(i.material_id, i.material?.title ?? 'Untitled'); });
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all]);
  const scoped = material ? all.filter((i) => i.material_id === material) : all;
  const items = filter === 'all' ? scoped : scoped.filter((i) => i.review_status === filter);
  const counts = { all: scoped.length, needs_review: scoped.filter((i) => i.review_status === 'needs_review').length, draft: scoped.filter((i) => i.review_status === 'draft').length };
  const index = Math.max(0, items.findIndex((i) => i.id === currentId));
  const current = items[index] ?? null;

  // Keep the selection pointing at something that still exists.
  useEffect(() => {
    if (items.length && !items.some((i) => i.id === currentId)) setCurrentId(items[0]!.id);
  }, [items, currentId]);

  const go = useCallback((delta: number) => {
    const next = items[Math.min(items.length - 1, Math.max(0, index + delta))];
    if (next) setCurrentId(next.id);
  }, [items, index]);

  /** After acting on the current question, move to the one after it (or before, at the end). */
  const advanceFrom = useCallback((ids: string[]) => {
    const rest = items.filter((i) => !ids.includes(i.id));
    const after = items.slice(index + 1).find((i) => !ids.includes(i.id)) ?? rest[rest.length - 1];
    setCurrentId(after?.id ?? null);
  }, [items, index]);

  const decide = useMutation({
    mutationFn: async ({ ids, accept }: { ids: string[]; accept: boolean; label: string }) => {
      const values = accept ? { is_active: true, review_status: 'approved' } : { review_status: 'rejected' };
      unwrap(await sb().from('questions').update(values).in('id', ids));
    },
    onMutate: ({ ids }) => {
      const prev = all.filter((i) => ids.includes(i.id)).map((i) => ({ id: i.id, status: i.review_status }));
      advanceFrom(ids);
      return { prev };
    },
    onSuccess: (_, { ids, label }, ctx) => {
      setSelected((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; });
      setUndo({ label, prev: ctx?.prev ?? [] });
      qc.invalidateQueries({ queryKey: ['review-queue'] });
      qc.invalidateQueries({ queryKey: ['questions'] });
    },
    onError: (e) => toastError(e),
  });

  const revert = useMutation({
    mutationFn: async (prev: { id: string; status: Status }[]) => {
      for (const status of ['draft', 'needs_review'] as const) {
        const ids = prev.filter((p) => p.status === status).map((p) => p.id);
        if (ids.length) unwrap(await sb().from('questions').update({ is_active: false, review_status: status }).in('id', ids));
      }
    },
    onSuccess: (_, prev) => {
      setUndo(null);
      setCurrentId(prev[0]?.id ?? null);
      qc.invalidateQueries({ queryKey: ['review-queue'] });
      qc.invalidateQueries({ queryKey: ['questions'] });
    },
    onError: (e) => toastError(e),
  });

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(t);
  }, [undo]);

  async function regenerate(item: Item) {
    if (regenerating) return;
    setRegenerating(item.id);
    let newId: string | null = null;
    let warning: string | null = null;
    try {
      await streamGenerate({ replace_question_id: item.id, count: 1 }, (e) => {
        if (e.type === 'question') newId = e.question.id;
        if (e.type === 'warning') warning = e.message;
      });
      if (newId) {
        toast('Replacement written', { description: 'The old version was rejected and kept for reference.' });
        await qc.invalidateQueries({ queryKey: ['review-queue'] });
        setCurrentId(newId);
      } else {
        toast("Couldn't write a replacement", { description: warning ?? 'Try again, or edit the question yourself.' });
      }
    } catch (e) {
      toast("Couldn't write a replacement", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setRegenerating(null);
    }
  }

  const accept = (ids: string[]) => decide.mutate({ ids, accept: true, label: ids.length === 1 ? 'Question accepted into your bank.' : `${ids.length} questions accepted into your bank.` });
  const reject = (ids: string[]) => decide.mutate({ ids, accept: false, label: ids.length === 1 ? 'Question rejected.' : `${ids.length} questions rejected.` });
  const edit = (item: Item) => router.push(`/teacher/questions/${item.id}?from=review`);

  // Keyboard: A accept · E edit · R regenerate · X reject · J/K or ↓/↑ next/previous.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || !current || decide.isPending || regenerating) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k === 'a') accept([current.id]);
      else if (k === 'x') reject([current.id]);
      else if (k === 'e') edit(current);
      else if (k === 'r') void regenerate(current);
      else if (k === 'j' || e.key === 'ArrowDown') go(1);
      else if (k === 'k' || e.key === 'ArrowUp') go(-1);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const matched = items.filter((i) => i.review_status === 'draft');
  const sel = [...selected].filter((id) => items.some((i) => i.id === id));

  return (
    <>
      <PageHeader
        title="Review AI questions"
        description="Check each question against the passage it came from. Accept what's right, edit what's close, reject the rest. Nothing here reaches your bank or a test until you accept it."
        actions={<Link href="/teacher/questions/generate" className={buttonVariants({ variant: 'outline' })}>Generate more</Link>}
      />

      {queue.isPending ? <Placeholder className="h-[32rem]" /> : queue.isError ? (
        <EmptyState title="Couldn't load the review queue">Check your connection and reload.</EmptyState>
      ) : !all.length ? (
        <EmptyState
          icon={<Inbox />}
          title={run ? 'Everything from this run is reviewed' : 'Nothing waiting for review'}
          action={<>
            <Link href="/teacher/questions/generate" className={buttonVariants()}>Generate questions</Link>
            {run ? <Link href="/teacher/questions/review" className={buttonVariants({ variant: 'outline' })}>Show all waiting questions</Link> : null}
          </>}
        >
          Generated questions wait here until you accept them. Accepted ones are in your <Link href="/teacher/questions" className="underline underline-offset-4">question bank</Link>.
        </EmptyState>
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <Tabs<Filter>
              value={filter}
              onChange={(f) => { setFilter(f); setSelected(new Set()); }}
              items={[
                { value: 'all', label: 'All waiting', count: counts.all },
                { value: 'needs_review', label: 'Flagged', count: counts.needs_review },
                { value: 'draft', label: 'Matched the source', count: counts.draft },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              {run ? (
                <Link href="/teacher/questions/review" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                  From one generation run <X aria-hidden /><span className="sr-only">Show all runs</span>
                </Link>
              ) : null}
              {materials.length > 1 ? (
                <Select aria-label="Material" value={material} onChange={(e) => { setMaterial(e.target.value); setSelected(new Set()); }} className="h-9 w-56">
                  <option value="">All material</option>
                  {materials.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </Select>
              ) : null}
              {sel.length ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => reject(sel)} disabled={decide.isPending}>Reject {sel.length}</Button>
                  <Button size="sm" onClick={() => accept(sel)} disabled={decide.isPending}><Check aria-hidden /> Accept {sel.length} selected</Button>
                </>
              ) : matched.length > 1 ? (
                <Button size="sm" variant="outline" onClick={() => setConfirmAll(true)} disabled={decide.isPending}>
                  <Check aria-hidden /> Accept all {matched.length} that matched
                </Button>
              ) : null}
            </div>
          </div>

          {undo ? (
            <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-md border bg-card px-4 py-2 text-sm">
              <span>{undo.label}</span>
              <Button variant="ghost" size="sm" onClick={() => revert.mutate(undo.prev)} disabled={revert.isPending}>Undo</Button>
            </div>
          ) : null}

          {!items.length ? (
            <EmptyState title={filter === 'needs_review' ? 'No flagged questions' : 'No questions here'}>
              {filter === 'needs_review' ? 'Every waiting question matched its passage.' : 'Try another filter.'}
            </EmptyState>
          ) : (
            <div className="grid items-start gap-4 xl:grid-cols-[17rem_1fr]">
              <QueueList
                items={items}
                currentId={current?.id ?? null}
                selected={selected}
                onSelect={setCurrentId}
                onToggle={(id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
                onToggleAll={(on) => setSelected(on ? new Set(items.map((i) => i.id)) : new Set())}
              />
              {current ? (
                <ReviewPanes
                  key={current.id}
                  item={current}
                  position={index + 1}
                  total={items.length}
                  busy={decide.isPending}
                  regenerating={regenerating === current.id}
                  onAccept={() => accept([current.id])}
                  onReject={() => reject([current.id])}
                  onEdit={() => edit(current)}
                  onRegenerate={() => void regenerate(current)}
                  onPrev={() => go(-1)}
                  onNext={() => go(1)}
                />
              ) : null}
            </div>
          )}
        </>
      )}

      <Dialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        title={`Accept ${matched.length} questions?`}
        description="These matched their source passage. They move into your question bank and can be added to tests. Flagged questions stay here for you to check."
        footer={<>
          <Button variant="ghost" onClick={() => setConfirmAll(false)}>Keep reviewing</Button>
          <Button onClick={() => { setConfirmAll(false); accept(matched.map((i) => i.id)); }}><Check aria-hidden /> Accept {matched.length} questions</Button>
        </>}
      />
    </>
  );
}

function QueueList({ items, currentId, selected, onSelect, onToggle, onToggleAll }: {
  items: Item[]; currentId: string | null; selected: Set<string>;
  onSelect: (id: string) => void; onToggle: (id: string) => void; onToggleAll: (on: boolean) => void;
}) {
  const allOn = items.every((i) => selected.has(i.id));
  return (
    <nav aria-label="Questions to review" className="hidden rounded-lg border bg-card xl:block">
      <label className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
        <Checkbox checked={allOn} onChange={(e) => onToggleAll(e.target.checked)} aria-label="Select all" />
        <span className="tabular-nums">{selected.size ? `${selected.size} selected` : `${items.length} waiting`}</span>
      </label>
      <ol className="max-h-[calc(100dvh-17rem)] divide-y overflow-y-auto">
        {items.map((i, n) => {
          const page = pageLabel(i.meta.source_pages);
          const active = i.id === currentId;
          return (
            <li key={i.id} className={cn('flex items-start gap-2 px-3 py-2.5', active ? 'bg-accent' : 'hover:bg-accent/50')}>
              <Checkbox className="mt-0.5" checked={selected.has(i.id)} onChange={() => onToggle(i.id)} aria-label={`Select question ${n + 1}`} />
              <button type="button" onClick={() => onSelect(i.id)} aria-current={active ? 'true' : undefined} className="min-w-0 flex-1 cursor-pointer text-left">
                <span className="line-clamp-2 text-sm leading-snug">{i.stem}</span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="font-mono tabular-nums">{String(n + 1).padStart(2, '0')}</span>
                  <span>{TYPE_LABEL[i.type as QuestionType] ?? i.type}</span>
                  {page ? <><span aria-hidden>·</span><span>{page}</span></> : null}
                  {i.review_status === 'needs_review' ? <span className="ml-auto font-medium text-foreground">Flagged</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ReviewPanes({ item, position, total, busy, regenerating, onAccept, onReject, onEdit, onRegenerate, onPrev, onNext }: {
  item: Item; position: number; total: number; busy: boolean; regenerating: boolean;
  onAccept: () => void; onReject: () => void; onEdit: () => void; onRegenerate: () => void; onPrev: () => void; onNext: () => void;
}) {
  const g = item.meta.grounding;
  const flagged = item.review_status === 'needs_review';
  return (
    <div className="grid min-w-0 overflow-hidden rounded-lg border bg-card lg:grid-cols-2">
      <section aria-label="Generated question" className="flex min-w-0 flex-col">
        <div className="flex items-center gap-2 border-b px-5 py-3 text-xs text-muted-foreground">
          <span>Question <span className="font-mono text-foreground tabular-nums">{position}</span> of <span className="font-mono tabular-nums">{total}</span></span>
          <span className="ml-auto flex gap-1">
            <Button variant="ghost" size="icon-sm" onClick={onPrev} disabled={position === 1} aria-label="Previous question (K)"><ArrowUp aria-hidden /></Button>
            <Button variant="ghost" size="icon-sm" onClick={onNext} disabled={position === total} aria-label="Next question (J)"><ArrowDown aria-hidden /></Button>
          </span>
        </div>
        <div className="flex-1 space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge>{TYPE_LABEL[item.type as QuestionType] ?? item.type}</Badge>
            <Badge variant="muted">{DIFF_LABEL[item.difficulty] ?? item.difficulty}</Badge>
            {item.bloom ? <Badge variant="muted" className="capitalize">{item.bloom}</Badge> : null}
            {item.topic ? <Badge variant="muted">{item.topic}</Badge> : null}
          </div>
          {regenerating ? (
            <div className="flex min-h-48 items-center justify-center gap-3 rounded-md bg-muted text-sm text-muted-foreground">
              <Spinner /> Writing a replacement from the same passage…
            </div>
          ) : (
            <QuestionPreview q={item.preview} />
          )}
          {flagged && g ? (
            <Notice tone="strong">
              <p className="font-medium">Check this one against the source</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                {(g.reasons.length ? g.reasons : ['the answer could not be confirmed from the passage']).map((r) => <li key={r} className="first-letter:uppercase">{r}</li>)}
              </ul>
            </Notice>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
          <Button onClick={onAccept} disabled={busy || regenerating}><Check aria-hidden /> Accept <Kbd>A</Kbd></Button>
          <Button variant="outline" onClick={onEdit} disabled={busy || regenerating}><Pencil aria-hidden /> Edit <Kbd>E</Kbd></Button>
          <Button variant="outline" onClick={onRegenerate} disabled={busy || regenerating}><RefreshCw aria-hidden /> Regenerate <Kbd>R</Kbd></Button>
          <Button variant="ghost" onClick={onReject} disabled={busy || regenerating} className="sm:ml-auto"><X aria-hidden /> Reject <Kbd>X</Kbd></Button>
        </div>
      </section>
      <SourcePane item={item} />
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="ml-1 hidden rounded border border-current px-1 font-mono text-[0.6875rem] leading-4 opacity-60 md:inline">{children}</kbd>;
}

function SourcePane({ item }: { item: Item }) {
  const ids = item.grounding_chunk_ids ?? [];
  const chunks = useQuery({
    queryKey: ['chunks', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const rows = unwrap(await sb().from('material_chunks').select('id, content, page_from, page_to, section_heading, chunk_index').in('id', ids)) as Chunk[];
      const best = item.meta.best_chunk_id;
      return rows.sort((a, b) => (a.id === best ? -1 : b.id === best ? 1 : ids.indexOf(a.id) - ids.indexOf(b.id)));
    },
  });
  const [tab, setTab] = useState(0);
  const chunk = chunks.data?.[tab] ?? null;
  const quote = item.meta.source_quote;
  const hl = chunk ? findQuote(chunk.content, quote) : null;
  const pages = chunk ? (chunk.page_from ? (chunk.page_to && chunk.page_to !== chunk.page_from ? `Pages ${chunk.page_from}–${chunk.page_to}` : `Page ${chunk.page_from}`) : null) : null;
  const isPdf = item.material?.source_type === 'pdf';

  async function openFile() {
    if (!item.material?.storage_path) return;
    const { data, error } = await sb().storage.from('materials').createSignedUrl(item.material.storage_path, 300);
    if (error) return toastError(error);
    // PDF viewers honour #page=N, so the file opens where the passage is.
    window.open(isPdf && chunk?.page_from ? `${data.signedUrl}#page=${chunk.page_from}` : data.signedUrl, '_blank', 'noopener');
  }

  return (
    <section aria-label="Source passage" className="flex min-w-0 flex-col border-t bg-muted/50 lg:border-t-0 lg:border-l">
      <div className="flex items-center gap-2 border-b px-5 py-3 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">From <span className="font-medium text-foreground">{item.material?.title ?? 'your material'}</span></span>
        {item.material?.storage_path ? (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={openFile}>Open file<ExternalLink aria-hidden /></Button>
        ) : null}
      </div>
      <div className="flex-1 p-5">
        {!ids.length ? (
          <p className="text-sm text-muted-foreground">No source passage was recorded for this question.</p>
        ) : chunks.isPending ? (
          <Placeholder className="h-64" />
        ) : !chunk ? (
          <p className="text-sm text-muted-foreground">The passage is no longer available. The material may have been reprocessed or deleted, so check this question carefully or regenerate it.</p>
        ) : (
          <>
            <p className="font-display text-3xl leading-none tabular-nums">{pages ?? `Passage ${chunk.chunk_index + 1}`}</p>
            {chunk.section_heading ? <p className="mt-2 text-sm text-muted-foreground">{chunk.section_heading}</p> : null}
            {chunks.data!.length > 1 ? (
              <div className="mt-4 flex flex-wrap gap-1" role="tablist" aria-label="Passages this question cites">
                {chunks.data!.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={i === tab}
                    onClick={() => setTab(i)}
                    className={cn('h-8 cursor-pointer rounded-md border px-2.5 text-xs', i === tab ? 'border-foreground bg-card font-medium' : 'border-transparent text-muted-foreground hover:bg-card')}
                  >
                    {pageLabel(null, c.page_from, c.page_to) ?? `Passage ${c.chunk_index + 1}`}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="mt-4 max-h-[calc(100dvh-24rem)] min-h-40 overflow-y-auto pr-1 text-sm leading-relaxed whitespace-pre-wrap">
              {hl ? (
                <>{hl.before}<mark className="rounded-sm bg-foreground/10 px-0.5 font-medium text-foreground underline decoration-foreground/40 underline-offset-4">{hl.match}</mark>{hl.after}</>
              ) : chunk.content}
            </div>
            {quote && (!hl || hl.partial) ? (
              <div className="mt-4 border-t pt-3 text-sm">
                <p className="text-xs text-muted-foreground">{hl?.partial ? 'Only the start of the quoted sentence appears word-for-word in this passage:' : "The quoted sentence isn't in this passage word-for-word:"}</p>
                <p className="mt-1 italic">“{quote}”</p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
