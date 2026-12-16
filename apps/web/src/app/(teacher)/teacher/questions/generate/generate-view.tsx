'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Square, Upload } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TYPE_LABEL, type QuestionType } from '@parakh/core';
import {
  Badge, Button, buttonVariants, Checkbox, cn, EmptyState, Field, Input, Notice, PageHeader, Placeholder, Select, Tabs, Textarea,
} from '@parakh/ui';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { QuestionPreview } from '@/components/rag/question-preview';
import { RagStatus } from '@/components/rag/rag-status';
import { sb, unwrap } from '@/lib/db';
import {
  DEFAULT_GEN_TYPES, DIFFICULTY_PRESETS, GEN_TYPES, pageLabel, streamGenerate, useRagHealth, type GenerateBody, type GenQuestion, type RagEvent,
} from '@/lib/rag';

type Mode = 'material' | 'topic' | 'syllabus';
type Mat = { id: string; title: string; source_type: string; status: string; chunk_count: number; page_count: number | null; folder_id: string | null };
type Run =
  | { phase: 'idle' }
  | { phase: 'running' | 'done' | 'error'; info?: Extract<RagEvent, { type: 'run' }>; questions: GenQuestion[]; warnings: string[]; done?: Extract<RagEvent, { type: 'done' }>; error?: string };

const DIFF_LABEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const MAX_MATERIALS = 20;

export function GenerateView() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const folders = useFolders();
  const health = useRagHealth();

  const [mode, setMode] = useState<Mode>('material');
  const [picked, setPicked] = useState<Set<string>>(() => new Set(params.getAll('material')));
  const [filter, setFilter] = useState('');
  const [topic, setTopic] = useState('');
  const [topicsText, setTopicsText] = useState('');
  const [count, setCount] = useState(10);
  const [types, setTypes] = useState<Set<string>>(new Set(DEFAULT_GEN_TYPES));
  const [preset, setPreset] = useState('balanced');
  const [folderId, setFolderId] = useState('');
  const [instructions, setInstructions] = useState('');
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const materials = useQuery({
    queryKey: ['materials', 'for-generation'],
    queryFn: async () => unwrap(await sb().from('materials').select('id, title, source_type, status, chunk_count, page_count, folder_id').order('created_at', { ascending: false })) as Mat[],
  });
  const ready = useMemo(() => (materials.data ?? []).filter((m) => m.status === 'ready'), [materials.data]);
  const processing = (materials.data ?? []).filter((m) => m.status !== 'ready' && m.status !== 'failed').length;
  const shown = filter ? ready.filter((m) => m.title.toLowerCase().includes(filter.toLowerCase())) : ready;

  const topics = topicsText.split('\n').map((t) => t.trim()).filter(Boolean);
  const problem =
    !types.size ? 'Choose at least one question type.'
    : count < 1 || count > 30 ? 'Ask for between 1 and 30 questions.'
    : mode === 'material' && !picked.size ? 'Choose at least one material.'
    : mode === 'topic' && !topic.trim() ? 'Enter a topic.'
    : mode === 'syllabus' && !topics.length ? 'Add at least one syllabus topic, one per line.'
    : mode === 'syllabus' && topics.length > 20 ? 'Use at most 20 syllabus topics.'
    : mode === 'syllabus' && topics.length > count ? 'Ask for at least one question per syllabus topic.'
    : null;
  const h = health.data;
  const serviceReady = !!h && h.online && !h.supabase.missing.length && h.embedding.ready && h.llm.configured;
  const running = run.phase === 'running';

  function toggle(set: Set<string>, v: string, max = Infinity) {
    const n = new Set(set);
    if (n.has(v)) n.delete(v); else if (n.size < max) n.add(v);
    return n;
  }

  async function start() {
    if (problem || running) return;
    const body: GenerateBody = {
      mode,
      material_ids: [...picked],
      count,
      types: GEN_TYPES.filter((t) => types.has(t)),
      difficulty: DIFFICULTY_PRESETS[preset]!.mix,
      folder_id: folderId || null,
      instructions: instructions.trim() || undefined,
      ...(mode === 'topic' ? { topic: topic.trim() } : {}),
      ...(mode === 'syllabus' ? { topics } : {}),
    };
    const ctrl = new AbortController();
    abort.current = ctrl;
    setRun({ phase: 'running', questions: [], warnings: [] });
    const patch = (f: (r: Extract<Run, { questions: GenQuestion[] }>) => Partial<Extract<Run, { questions: GenQuestion[] }>>) =>
      setRun((r) => (r.phase === 'idle' ? r : { ...r, ...f(r) }));
    try {
      await streamGenerate(body, (e) => {
        if (e.type === 'run') patch(() => ({ info: e }));
        else if (e.type === 'question') patch((r) => ({ questions: [...r.questions, e.question] }));
        else if (e.type === 'warning') patch((r) => ({ warnings: r.warnings.includes(e.message) ? r.warnings : [...r.warnings, e.message] }));
        else if (e.type === 'done') patch(() => ({ phase: 'done', done: e }));
      }, ctrl.signal);
      patch((r) => (r.phase === 'running' ? { phase: 'done' } : {}));
    } catch (e) {
      if (ctrl.signal.aborted) patch(() => ({ phase: 'done' }));
      else patch(() => ({ phase: 'error', error: e instanceof Error ? e.message : 'Generation failed. Try again.' }));
    } finally {
      abort.current = null;
      qc.invalidateQueries({ queryKey: ['review-queue'] });
    }
  }

  const folderRows = folders.data ?? [];
  return (
    <>
      <PageHeader
        title="Generate questions"
        description="Questions are written from your own material, each tied to the page it came from. They wait in the review queue: nothing reaches your bank or a test until you accept it."
        actions={<Link href="/teacher/questions/review" className={buttonVariants({ variant: 'outline' })}>Review queue</Link>}
      />
      <RagStatus health={h} need="generate" className="mb-6" />

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(20rem,26rem)_1fr]">
        <form
          className="space-y-6"
          onSubmit={(e) => { e.preventDefault(); void start(); }}
          aria-label="What to generate"
        >
          <fieldset disabled={running} className="space-y-6">
            <div>
              <Tabs<Mode>
                value={mode}
                onChange={setMode}
                items={[{ value: 'material', label: 'From material' }, { value: 'topic', label: 'On a topic' }, { value: 'syllabus', label: 'From a syllabus' }]}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                {mode === 'material' ? 'Questions are spread across everything in the material you choose.'
                  : mode === 'topic' ? 'Finds the passages about one topic and writes questions from those.'
                  : 'Paste your syllabus units, one per line. Questions are shared out across them.'}
              </p>
            </div>

            {mode === 'topic' ? (
              <Field label="Topic" htmlFor="topic" hint="A concept, chapter or keyword, e.g. “Banker's algorithm”.">
                <Input id="topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={300} />
              </Field>
            ) : null}
            {mode === 'syllabus' ? (
              <Field label="Syllabus topics" htmlFor="topics" hint={`${topics.length} topic${topics.length === 1 ? '' : 's'} · one per line, up to 20`}>
                <Textarea id="topics" rows={6} value={topicsText} onChange={(e) => setTopicsText(e.target.value)} placeholder={'Process scheduling\nDeadlocks\nPaging and segmentation'} />
              </Field>
            ) : null}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                {mode === 'material' ? 'Material' : 'Search in'}
                {mode !== 'material' ? <span className="font-normal text-muted-foreground"> (none chosen = all your material)</span> : null}
              </legend>
              {materials.isPending ? <Placeholder className="h-40" /> : !ready.length ? (
                <EmptyState
                  className="py-8"
                  icon={<FileText />}
                  title={processing ? 'Your material is still being processed' : 'Upload material first'}
                  action={<Link href="/teacher/library" className={buttonVariants({ variant: 'outline', size: 'sm' })}><Upload aria-hidden /> Go to the library</Link>}
                >
                  {processing ? `${processing} file${processing === 1 ? ' is' : 's are'} being read and indexed. This page updates when they are ready.` : 'Questions are written from your PDFs, slides and notes.'}
                </EmptyState>
              ) : (
                <>
                  {ready.length > 8 ? <Input aria-label="Filter material" placeholder="Filter by title" value={filter} onChange={(e) => setFilter(e.target.value)} /> : null}
                  <ul className="max-h-72 divide-y overflow-y-auto rounded-md border bg-card">
                    {shown.map((m) => (
                      <li key={m.id}>
                        <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-accent/60">
                          <Checkbox className="mt-0.5" checked={picked.has(m.id)} onChange={() => setPicked((s) => toggle(s, m.id, MAX_MATERIALS))} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{m.title}</span>
                            <span className="block text-xs text-muted-foreground">
                              <span className="font-mono uppercase">{m.source_type}</span>
                              {m.page_count ? <> · <span className="tabular-nums">{m.page_count}</span> {m.source_type === 'pptx' ? 'slides' : 'pages'}</> : null}
                              {' · '}<span className="tabular-nums">{m.chunk_count}</span> passages
                              {m.folder_id ? <> · {folderPath(folderRows, m.folder_id)}</> : null}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                    {!shown.length ? <li className="px-3 py-4 text-sm text-muted-foreground">No material matches “{filter}”.</li> : null}
                  </ul>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {picked.size} of {ready.length} chosen{picked.size >= MAX_MATERIALS ? ` (limit ${MAX_MATERIALS})` : ''}
                    {processing ? ` · ${processing} more still processing` : ''}
                  </p>
                </>
              )}
            </fieldset>

            <div className="grid grid-cols-[7rem_1fr] gap-4">
              <Field label="Questions" htmlFor="count">
                <Input id="count" type="number" min={1} max={30} value={count} onChange={(e) => setCount(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className="tabular-nums" />
              </Field>
              <Field label="Difficulty" htmlFor="difficulty">
                <Select id="difficulty" value={preset} onChange={(e) => setPreset(e.target.value)}>
                  {Object.entries(DIFFICULTY_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
              </Field>
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">Question types</legend>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {GEN_TYPES.map((t) => (
                  <label key={t} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={types.has(t)} onChange={() => setTypes((s) => toggle(s, t))} />
                    {TYPE_LABEL[t as QuestionType]}
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Save accepted questions to" htmlFor="folder">
              <Select id="folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                <option value="">No folder</option>
                {folderRows.map((f) => <option key={f.id} value={f.id}>{folderPath(folderRows, f.id)}</option>)}
              </Select>
            </Field>

            <Field label={<>Instructions <span className="font-normal text-muted-foreground">(optional)</span></>} htmlFor="instructions" hint={`${instructions.length}/1000 · e.g. “Use numbers from Indian contexts” or “Skip the history of the algorithm”.`}>
              <Textarea id="instructions" rows={3} maxLength={1000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </Field>
          </fieldset>

          <div className="space-y-2">
            {running ? (
              <Button type="button" variant="outline" className="w-full" onClick={() => abort.current?.abort()}><Square aria-hidden /> Stop generating</Button>
            ) : (
              <Button type="submit" className="w-full" disabled={!!problem || !serviceReady}>Generate {count || ''} question{count === 1 ? '' : 's'}</Button>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {running ? 'Leaving this page stops generation. Questions already written stay in the review queue.' : problem ?? (h?.online && h.llm.configured ? `Uses ${h.llm.model ?? h.llm.provider}.` : '')}
            </p>
          </div>
        </form>

        <Results run={run} onRetry={() => void start()} />
      </div>
    </>
  );
}

function Results({ run, onRetry }: { run: Run; onRetry: () => void }) {
  if (run.phase === 'idle') {
    return (
      <section aria-label="Generated questions" className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">
        <h2 className="font-display text-xl font-medium text-foreground">Questions appear here as they are written</h2>
        <ol className="mt-4 max-w-prose list-decimal space-y-2 pl-5">
          <li>The passages that best cover your request are picked from your material.</li>
          <li>Each question is written from one passage and quotes the sentence that proves its answer.</li>
          <li>Every answer is checked against its passage. Anything that doesn&apos;t clearly match is flagged for a closer look.</li>
        </ol>
      </section>
    );
  }
  const planned = run.done?.planned ?? run.info?.planned ?? 0;
  const saved = run.questions.length;
  const flagged = run.questions.filter((q) => q.needs_review).length;
  return (
    <section aria-label="Generated questions" className="min-w-0 space-y-4">
      <div className="rounded-lg border bg-card p-4" aria-live="polite">
        {run.phase === 'running' ? (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <p className="font-medium">{run.info ? 'Writing questions…' : 'Finding the right passages…'}</p>
              {planned ? <p className="tabular-nums text-muted-foreground">{saved} of {planned}</p> : null}
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={planned || 1} aria-valuenow={saved}>
              <div className="h-full bg-foreground transition-[width]" style={{ width: planned ? `${(saved / planned) * 100}%` : '4%' }} />
            </div>
          </>
        ) : run.phase === 'error' ? (
          <div className="space-y-3 text-sm">
            <p className="font-medium">Generation didn&apos;t start</p>
            <p className="text-muted-foreground">{run.error}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-medium">
                {saved ? `${saved} question${saved === 1 ? '' : 's'} ready to review` : 'No questions were written'}
                {run.done?.seconds ? <span className="font-normal text-muted-foreground tabular-nums"> · {Math.round(run.done.seconds)} s</span> : null}
              </p>
              <p className="text-muted-foreground">
                {run.done ? null : saved ? 'Stopped early. ' : ''}
                {flagged ? `${flagged} flagged for a closer look. ` : saved ? 'All of them matched their passage. ' : ''}
                {run.done?.dropped ? `${run.done.dropped} draft${run.done.dropped === 1 ? ' was' : 's were'} discarded as unusable.` : ''}
              </p>
            </div>
            {saved ? (
              <Link href={run.done?.run_id || run.info?.run_id ? `/teacher/questions/review?run=${run.done?.run_id ?? run.info?.run_id}` : '/teacher/questions/review'} className={buttonVariants()}>
                Review these questions
              </Link>
            ) : null}
          </div>
        )}
      </div>

      {run.warnings.length ? (
        <Notice>
          <ul className="space-y-1">{run.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      ) : null}

      <ol className="space-y-3">
        {run.questions.map((q, i) => <GeneratedCard key={q.id} q={q} n={i + 1} />)}
      </ol>
    </section>
  );
}

function GeneratedCard({ q, n }: { q: GenQuestion; n: number }) {
  const page = pageLabel(q.source.pages);
  return (
    <li className={cn('rounded-lg border bg-card p-4', q.needs_review && 'border-foreground')}>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-mono text-foreground tabular-nums">{String(n).padStart(2, '0')}</span>
        <span>{TYPE_LABEL[q.type as QuestionType] ?? q.type}</span>
        <span aria-hidden>·</span>
        <span>{DIFF_LABEL[q.difficulty]}</span>
        {q.bloom ? <><span aria-hidden>·</span><span className="capitalize">{q.bloom}</span></> : null}
        {page ? <span className="ml-auto font-medium text-foreground">{page}</span> : null}
        {q.needs_review ? <Badge variant="strong" title={q.grounding.reasons.join('; ')}>Check the source</Badge> : null}
      </div>
      <QuestionPreview q={q} size="sm" showExplanation={false} />
      <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
        <span className="italic">“{q.source.quote}”</span>
        <span className="not-italic"> — {q.source.material_title ?? 'Your material'}{page ? `, ${page}` : ''}</span>
      </p>
    </li>
  );
}
