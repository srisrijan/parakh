'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  blankDraft, EDITABLE_TYPES, mapError, OPTION_TYPES, type Bloom, type Difficulty, type QuestionDraft, type QuestionType, TYPE_LABEL, validateDraft,
} from '@parakh/core';
import { Button, Card, cn, Field, Input, Notice, Select, Textarea, toast } from '@parakh/ui';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { sb, unwrap } from '@/lib/db';

const BLOOMS: Bloom[] = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];

export function QuestionEditor({ initial, questionId, version, usedIn, returnTo }: {
  initial: QuestionDraft;
  questionId?: string;
  version?: number;
  usedIn?: { title: string; status: string }[];
  /** Where a plain save goes (default: the bank). The review queue passes itself. */
  returnTo?: string;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const folders = useFolders();
  const courses = useQuery({ queryKey: ['courses-min'], queryFn: async () => unwrap(await sb().from('courses').select('id, code, name').order('name')) });
  const [d, setD] = useState<QuestionDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [tagText, setTagText] = useState((initial.tags ?? []).join(', '));
  const set = (p: Partial<QuestionDraft>) => setD((cur) => ({ ...cur, ...p }));
  const setKey = (p: Partial<QuestionDraft['key']>) => setD((cur) => ({ ...cur, key: { ...cur.key, ...p } }));
  const locked = (usedIn ?? []).some((u) => u.status !== 'draft');

  const save = useMutation({
    mutationFn: async (andNew: boolean) => {
      const draft: QuestionDraft = { ...d, tags: tagText.split(',').map((t) => t.trim()).filter(Boolean) };
      const problem = validateDraft(draft);
      if (problem) throw { message: `INVALID_QUESTION: ${problem}` };
      const res = unwrap(await sb().rpc('save_question', { p_draft: draft as never, p_question_id: questionId ?? undefined })) as { id: string; version: number; forked: boolean };
      return { ...res, andNew };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['questions'] });
      setError(null);
      if (r.forked) toast(`Saved as version ${r.version}`, { description: 'Published tests keep the version students saw. Draft tests now use this one.' });
      else toast(questionId ? 'Question saved' : 'Question added to the bank');
      if (r.andNew) {
        setD({ ...blankDraft(d.type), difficulty: d.difficulty, topic: d.topic, folder_id: d.folder_id, course_id: d.course_id, default_marks: d.default_marks });
        router.replace(`/teacher/questions/new?type=${d.type}`);
        window.scrollTo(0, 0);
      } else router.push(r.forked || !questionId ? `/teacher/questions/${r.id}` : returnTo ?? '/teacher/questions');
    },
    onError: (e) => setError(mapError(e).message),
  });

  function changeType(t: QuestionType) {
    const blank = blankDraft(t);
    // Keep the stem and metadata; reset the type-specific parts.
    setD((cur) => ({ ...cur, type: t, options: blank.options && OPTION_TYPES.includes(cur.type) && t !== 'true_false' && cur.type !== 'true_false' ? cur.options : blank.options, key: OPTION_TYPES.includes(t) && OPTION_TYPES.includes(cur.type) && t !== 'true_false' && cur.type !== 'true_false' ? { correct: t === 'mcq_single' ? (cur.key.correct ?? []).slice(0, 1) : cur.key.correct } : blank.key }));
  }

  const opts = d.options ?? [];
  const correct = new Set(d.key.correct ?? []);
  function toggleCorrect(i: number) {
    if (d.type === 'mcq_multi') {
      const n = new Set(correct);
      if (n.has(i)) n.delete(i); else n.add(i);
      setKey({ correct: [...n].sort((a, b) => a - b) });
    } else setKey({ correct: [i] });
  }
  function moveOption(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= opts.length) return;
    const next = [...opts];
    [next[i], next[j]] = [next[j]!, next[i]!];
    const remap = (k: number) => (k === i ? j : k === j ? i : k);
    set({ options: next });
    setKey({ correct: (d.key.correct ?? []).map(remap).sort((a, b) => a - b) });
  }
  function removeOption(i: number) {
    set({ options: opts.filter((_, k) => k !== i) });
    setKey({ correct: (d.key.correct ?? []).filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)) });
  }

  return (
    <form
      className="grid gap-6 lg:grid-cols-[1fr_20rem]"
      onSubmit={(e) => { e.preventDefault(); save.mutate(false); }}
      onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save.mutate(false); } }}
    >
      <div className="min-w-0 space-y-6">
        {locked ? (
          <Notice tone="strong">
            This question is on a published paper ({usedIn!.filter((u) => u.status !== 'draft').map((u) => u.title).join(', ')}). Saving creates version {(version ?? 1) + 1};
            students who already sat it keep the version they saw. To fix a wrong answer key on that paper, use “Correct answer key” on the test’s results page instead.
          </Notice>
        ) : null}

        <Field label="Question type" htmlFor="qtype">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" id="qtype">
            {EDITABLE_TYPES.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={d.type === t} onClick={() => changeType(t)}
                className={cn('h-9 cursor-pointer rounded-md border px-3 text-sm', d.type === t ? 'border-foreground bg-primary text-primary-foreground' : 'border-input hover:bg-accent')}>
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Question" htmlFor="stem" hint={d.type === 'fill_blank' ? 'Mark the blank with ______ (six underscores).' : undefined}>
          <Textarea id="stem" value={d.stem} onChange={(e) => set({ stem: e.target.value })} rows={4} required autoFocus={!questionId} placeholder="Type the question as students will see it." />
        </Field>

        {OPTION_TYPES.includes(d.type) ? (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Options <span className="font-normal text-muted-foreground">— {d.type === 'mcq_multi' ? 'tick every correct option' : 'tick the correct option'}</span></legend>
            {opts.map((o, i) => (
              <div key={i} className={cn('flex items-center gap-2 rounded-md border bg-card p-1.5 pl-2', correct.has(i) && 'border-foreground')}>
                <button type="button" onClick={() => toggleCorrect(i)} aria-pressed={correct.has(i)} aria-label={`Mark option ${String.fromCharCode(65 + i)} correct`}
                  className={cn('grid size-8 shrink-0 cursor-pointer place-items-center border font-mono text-xs', d.type === 'mcq_multi' ? 'rounded-md' : 'rounded-full', correct.has(i) ? 'border-foreground bg-primary text-primary-foreground' : 'border-input')}>
                  {correct.has(i) ? <Check className="size-4" aria-hidden /> : String.fromCharCode(65 + i)}
                </button>
                <Input value={o.content} disabled={d.type === 'true_false'} onChange={(e) => set({ options: opts.map((x, k) => (k === i ? { content: e.target.value } : x)) })}
                  aria-label={`Option ${String.fromCharCode(65 + i)}`} className="border-transparent focus-visible:border-input" placeholder={`Option ${String.fromCharCode(65 + i)}`} />
                {d.type !== 'true_false' ? (
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon-sm" aria-label="Move up" onClick={() => moveOption(i, -1)} disabled={i === 0}><ArrowUp aria-hidden /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Move down" onClick={() => moveOption(i, 1)} disabled={i === opts.length - 1}><ArrowDown aria-hidden /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove option" onClick={() => removeOption(i)} disabled={opts.length <= 2}><X aria-hidden /></Button>
                  </div>
                ) : null}
              </div>
            ))}
            {d.type !== 'true_false' && opts.length < 8 ? (
              <Button variant="outline" size="sm" onClick={() => set({ options: [...opts, { content: '' }] })}><Plus aria-hidden /> Add option</Button>
            ) : null}
          </fieldset>
        ) : null}

        {d.type === 'numeric' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Correct value" htmlFor="nv">
              <Input id="nv" type="number" step="any" inputMode="decimal" className="font-mono" value={d.key.numeric_value ?? ''} onChange={(e) => setKey({ numeric_value: e.target.value === '' ? null : Number(e.target.value) })} />
            </Field>
            <Field label="Accept within ±" htmlFor="nt" hint="0 means the answer must match exactly.">
              <Input id="nt" type="number" step="any" min={0} className="font-mono" value={d.key.numeric_tolerance ?? 0} onChange={(e) => setKey({ numeric_tolerance: Number(e.target.value) || 0 })} />
            </Field>
          </div>
        ) : null}

        {d.type === 'fill_blank' || d.type === 'short_answer' ? (
          <AcceptedAnswers values={d.key.accepted_answers ?? []} onChange={(v) => setKey({ accepted_answers: v })} required={d.type === 'fill_blank'}
            caseSensitive={!!d.key.case_sensitive} onCase={(v) => setKey({ case_sensitive: v })} />
        ) : null}
        {d.type === 'long_answer' ? (
          <Notice>Long answers are marked by hand in the grading workspace after students submit.</Notice>
        ) : null}
        {d.type === 'short_answer' && !(d.key.accepted_answers ?? []).length ? (
          <p className="text-sm text-muted-foreground">With no accepted answers, short answers go to the grading workspace for you to mark.</p>
        ) : null}

        <Field label={<>Explanation <span className="font-normal text-muted-foreground">(shown after results, if you allow it)</span></>} htmlFor="expl">
          <Textarea id="expl" rows={3} value={d.explanation ?? ''} onChange={(e) => set({ explanation: e.target.value })} />
        </Field>

        {error ? <Notice tone="strong"><span role="alert">{error}</span></Notice> : null}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button type="submit" disabled={save.isPending}>{questionId ? (locked ? `Save as version ${(version ?? 1) + 1}` : 'Save question') : 'Add to bank'}</Button>
          {!questionId ? <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(true)}>Add and write another</Button> : null}
          <Button variant="ghost" onClick={() => router.back()}>Cancel</Button>
          <span className="ml-auto hidden self-center text-xs text-muted-foreground sm:block">Ctrl + Enter saves</span>
        </div>
      </div>

      <aside className="space-y-4">
        <Card className="space-y-4 p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Marks" htmlFor="marks"><Input id="marks" type="number" min={0} step="0.25" className="font-mono" value={d.default_marks ?? 1} onChange={(e) => set({ default_marks: Number(e.target.value) })} /></Field>
            <Field label="Negative" htmlFor="neg"><Input id="neg" type="number" min={0} step="0.25" className="font-mono" value={d.default_negative ?? 0} onChange={(e) => set({ default_negative: Number(e.target.value) })} /></Field>
          </div>
          <Field label="Difficulty" htmlFor="diff">
            <Select id="diff" value={d.difficulty ?? 'medium'} onChange={(e) => set({ difficulty: e.target.value as Difficulty })}>
              <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </Select>
          </Field>
          <Field label="Bloom level" htmlFor="bloom">
            <Select id="bloom" value={d.bloom ?? ''} onChange={(e) => set({ bloom: (e.target.value || null) as Bloom | null })}>
              <option value="">Not set</option>
              {BLOOMS.map((b) => <option key={b} value={b}>{b[0]!.toUpperCase() + b.slice(1)}</option>)}
            </Select>
          </Field>
          <Field label="Topic" htmlFor="topic"><Input id="topic" value={d.topic ?? ''} onChange={(e) => set({ topic: e.target.value })} placeholder="Scheduling algorithms" /></Field>
          <Field label="Subtopic" htmlFor="subtopic"><Input id="subtopic" value={d.subtopic ?? ''} onChange={(e) => set({ subtopic: e.target.value })} /></Field>
          <Field label="Tags" htmlFor="tags" hint="Comma-separated."><Input id="tags" value={tagText} onChange={(e) => setTagText(e.target.value)} /></Field>
          <Field label="Folder" htmlFor="folder">
            <Select id="folder" value={d.folder_id ?? ''} onChange={(e) => set({ folder_id: e.target.value || null })}>
              <option value="">No folder</option>
              {(folders.data ?? []).map((f) => <option key={f.id} value={f.id}>{folderPath(folders.data!, f.id)}</option>)}
            </Select>
          </Field>
          <Field label="Course" htmlFor="course">
            <Select id="course" value={d.course_id ?? ''} onChange={(e) => set({ course_id: e.target.value || null })}>
              <option value="">No course</option>
              {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}
            </Select>
          </Field>
        </Card>
        {questionId && usedIn?.length ? (
          <Card className="p-4 text-sm">
            <p className="font-medium">Used in</p>
            <ul className="mt-2 space-y-1 text-muted-foreground">{usedIn.map((u, i) => <li key={i}>{u.title} <span className="text-xs">· {u.status}</span></li>)}</ul>
          </Card>
        ) : null}
      </aside>
    </form>
  );
}

function AcceptedAnswers({ values, onChange, required, caseSensitive, onCase }: { values: string[]; onChange: (v: string[]) => void; required: boolean; caseSensitive: boolean; onCase: (v: boolean) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => { const v = draft.trim(); if (v && !values.includes(v)) onChange([...values, v]); setDraft(''); };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Accepted answers {required ? null : <span className="font-normal text-muted-foreground">(optional)</span>}</legend>
      <p className="text-sm text-muted-foreground">Any of these counts as correct. Extra spaces are ignored{caseSensitive ? '' : ', and so is capitalisation'}.</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-md border bg-card py-1 pr-1 pl-2 font-mono text-sm">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-accent"><Trash2 className="size-3.5" aria-hidden /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Type an answer and press Enter" aria-label="New accepted answer" className="font-mono" />
        <Button variant="outline" onClick={add}>Add</Button>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-foreground" checked={caseSensitive} onChange={(e) => onCase(e.target.checked)} /> Capitalisation must match</label>
    </fieldset>
  );
}
