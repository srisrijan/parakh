'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { mapError, TYPE_LABEL } from '@parakh/core';
import { Button, cn, Dialog, EmptyState, Field, Input, Placeholder, Select, toast } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtNum } from '@/lib/format';
import { AddQuestionsSheet } from './add-questions-sheet';
import { type Section, type TestFull, type TQ, usePaper } from './use-test';

type Group = { section: Section | null; items: TQ[] };

function groupPaper(questions: TQ[], sections: Section[]): Group[] {
  const groups: Group[] = [{ section: null, items: [] }, ...sections.map((s) => ({ section: s, items: [] as TQ[] }))];
  for (const q of questions) (groups.find((g) => g.section?.id === q.section_id) ?? groups[0]!).items.push(q);
  return groups;
}

export function PaperTab({ test }: { test: TestFull }) {
  const qc = useQueryClient();
  const paper = usePaper(test.id);
  const locked = test.status !== 'draft';
  const [order, setOrder] = useState<Group[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [addFor, setAddFor] = useState<{ sectionId: string | null } | null>(null);
  const [sectionDialog, setSectionDialog] = useState<{ section?: Section } | null>(null);

  useEffect(() => { if (paper.data) setOrder(groupPaper(paper.data.questions, paper.data.sections)); }, [paper.data]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['test', test.id] }); };

  // R5: one RPC rewrites every position in one transaction (deferred unique constraint).
  const reorder = useMutation({
    mutationFn: async (groups: Group[]) => {
      const items = groups.flatMap((g) => g.items.map((q) => ({ id: q.id, section_id: g.section?.id ?? '' })));
      unwrap(await sb().rpc('reorder_test_questions', { p_test_id: test.id, p_items: items as never }));
    },
    onSuccess: refresh,
    onError: (e) => { toastError(e, mapError(e).code === 'STALE_ORDER' ? 'The paper changed' : "Couldn't reorder"); refresh(); },
  });
  const updateMarks = useMutation({
    mutationFn: async (v: { id: string; marks?: number; negative_marks?: number }) => unwrap(await sb().from('test_questions').update(v).eq('id', v.id)),
    onSuccess: refresh,
    onError: (e) => toastError(e),
  });
  const remove = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await sb().rpc('remove_test_questions', { p_test_id: test.id, p_ids: ids })),
    onSuccess: () => { refresh(); toast('Removed from the paper'); },
    onError: (e) => toastError(e),
  });
  const removeSection = useMutation({
    mutationFn: async (s: Section) => {
      // Move its questions to "no section" first so nothing disappears.
      unwrap(await sb().from('test_questions').update({ section_id: null }).eq('section_id', s.id));
      unwrap(await sb().from('test_sections').delete().eq('id', s.id));
    },
    onSuccess: refresh,
    onError: (e) => toastError(e),
  });

  const flat = useMemo(() => (order ?? []).flatMap((g) => g.items), [order]);
  const number = new Map(flat.map((q, i) => [q.id, i + 1]));

  function commit(next: Group[]) { setOrder(next); reorder.mutate(next); }
  function moveTo(id: string, targetSection: string | null, beforeId: string | null) {
    if (!order) return;
    const item = flat.find((q) => q.id === id);
    if (!item) return;
    const next = order.map((g) => ({ ...g, items: g.items.filter((q) => q.id !== id) }));
    const g = next.find((x) => (x.section?.id ?? null) === targetSection) ?? next[0]!;
    const idx = beforeId ? g.items.findIndex((q) => q.id === beforeId) : -1;
    if (idx < 0) g.items.push(item); else g.items.splice(idx, 0, item);
    commit(next);
  }
  function nudge(id: string, dir: -1 | 1) {
    const i = flat.findIndex((q) => q.id === id);
    const j = i + dir;
    if (j < 0 || j >= flat.length || !order) return;
    // Swap within the flat order, keeping each item's group membership as of its new neighbour.
    const target = flat[j]!;
    const gTarget = order.find((g) => g.items.some((q) => q.id === target.id))!;
    moveTo(id, gTarget.section?.id ?? null, dir === -1 ? target.id : (gTarget.items[gTarget.items.findIndex((q) => q.id === target.id) + 1]?.id ?? null));
  }

  if (paper.isPending || !order) return <Placeholder className="h-96" />;

  const totalQ = flat.length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{totalQ}</span> question{totalQ === 1 ? '' : 's'} ·{' '}
          <span className="font-medium text-foreground tabular-nums">{fmtNum(test.total_marks)}</span> marks
          {locked ? ' · Published papers are locked. Unpublish to edit (only possible before anyone attempts it).' : ''}
        </p>
        {!locked ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSectionDialog({})}><Plus aria-hidden /> Section</Button>
            <Button onClick={() => setAddFor({ sectionId: null })}><Plus aria-hidden /> Add questions</Button>
          </div>
        ) : null}
      </div>

      {!totalQ && !paper.data!.sections.length ? (
        <EmptyState title="This paper is empty" action={!locked ? <Button onClick={() => setAddFor({ sectionId: null })}><Plus aria-hidden /> Add questions from the bank</Button> : undefined}>
          Pick questions from your bank. Add sections (Part A, Part B…) if the paper needs them.
        </EmptyState>
      ) : null}

      {order.map((g) => {
        if (!g.section && !g.items.length && order.length > 1) return null;
        return (
          <section key={g.section?.id ?? 'none'} aria-label={g.section?.title ?? 'Questions'}
            onDragOver={(e) => { if (dragId) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (dragId) moveTo(dragId, g.section?.id ?? null, null); setDragId(null); }}>
            {g.section ? (
              <div className="mb-2 flex flex-wrap items-center gap-2 border-b pb-2">
                <h3 className="font-display text-lg font-medium">{g.section.title}</h3>
                <span className="text-sm text-muted-foreground tabular-nums">{g.items.length} q · {fmtNum(g.items.reduce((s, q) => s + Number(q.marks), 0))} marks</span>
                {!locked ? (
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setAddFor({ sectionId: g.section!.id })}><Plus aria-hidden /> Add here</Button>
                    <Button size="sm" variant="ghost" onClick={() => setSectionDialog({ section: g.section! })}>Rename</Button>
                    <Button size="sm" variant="ghost" aria-label={`Delete section ${g.section.title}`} onClick={() => removeSection.mutate(g.section!)}><Trash2 aria-hidden /></Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {g.section?.instructions ? <p className="mb-2 text-sm text-muted-foreground">{g.section.instructions}</p> : null}
            {!g.items.length ? <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{locked ? 'No questions in this section.' : 'Drag questions here, or use “Add here”.'}</p> : (
              <ol className="divide-y rounded-lg border bg-card">
                {g.items.map((q) => (
                  <li key={q.id}
                    draggable={!locked}
                    onDragStart={(e) => { setDragId(q.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); }}
                    onDragEnd={() => setDragId(null)}
                    onDragOver={(e) => { if (dragId && dragId !== q.id) { e.preventDefault(); e.stopPropagation(); } }}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragId && dragId !== q.id) moveTo(dragId, g.section?.id ?? null, q.id); setDragId(null); }}
                    className={cn('flex items-start gap-3 px-3 py-3', dragId === q.id && 'opacity-40')}>
                    {!locked ? <GripVertical className="mt-1 size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden /> : null}
                    <span className="mt-0.5 w-8 shrink-0 font-mono text-sm text-muted-foreground tabular-nums">Q{number.get(q.id)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm">{q.questions?.stem}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{q.questions ? TYPE_LABEL[q.questions.type] : ''}{q.questions?.topic ? ` · ${q.questions.topic}` : ''}{q.questions && q.questions.version > 1 ? ` · v${q.questions.version}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <label className="sr-only" htmlFor={`m-${q.id}`}>Marks for Q{number.get(q.id)}</label>
                      <Input id={`m-${q.id}`} type="number" min={0} step="0.25" defaultValue={Number(q.marks)} disabled={locked} title="Marks"
                        onBlur={(e) => { const v = Number(e.target.value); if (v !== Number(q.marks) && v >= 0) updateMarks.mutate({ id: q.id, marks: v }); }}
                        className="h-8 w-16 px-2 text-right font-mono tabular-nums" />
                      {test.negative_marking ? (
                        <>
                          <label className="sr-only" htmlFor={`n-${q.id}`}>Negative marks for Q{number.get(q.id)}</label>
                          <Input id={`n-${q.id}`} type="number" min={0} step="0.25" defaultValue={Number(q.negative_marks)} disabled={locked} title="Negative marks"
                            onBlur={(e) => { const v = Number(e.target.value); if (v !== Number(q.negative_marks) && v >= 0) updateMarks.mutate({ id: q.id, negative_marks: v }); }}
                            className="h-8 w-16 px-2 text-right font-mono tabular-nums" />
                        </>
                      ) : null}
                      {!locked ? (
                        <>
                          <Button variant="ghost" size="icon-sm" aria-label={`Move Q${number.get(q.id)} up`} onClick={() => nudge(q.id, -1)} disabled={number.get(q.id) === 1}><ArrowUp aria-hidden /></Button>
                          <Button variant="ghost" size="icon-sm" aria-label={`Move Q${number.get(q.id)} down`} onClick={() => nudge(q.id, 1)} disabled={number.get(q.id) === totalQ}><ArrowDown aria-hidden /></Button>
                          {paper.data!.sections.length ? (
                            <Select aria-label="Section" className="w-32" value={g.section?.id ?? ''} onChange={(e) => moveTo(q.id, e.target.value || null, null)}>
                              <option value="">No section</option>
                              {paper.data!.sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                            </Select>
                          ) : null}
                          <Button variant="ghost" size="icon-sm" aria-label={`Remove Q${number.get(q.id)}`} onClick={() => remove.mutate([q.id])}><Trash2 aria-hidden /></Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
      {test.negative_marking && totalQ ? <p className="text-xs text-muted-foreground">Left box: marks for a correct answer. Right box: marks taken away for a wrong one.</p> : null}

      <AddQuestionsSheet test={test} sectionId={addFor?.sectionId ?? null} open={!!addFor} onClose={() => setAddFor(null)} onAdded={refresh}
        existing={new Set(flat.map((q) => q.question_id))} />
      <SectionDialog testId={test.id} state={sectionDialog} nextPosition={(paper.data!.sections.at(-1)?.position ?? 0) + 1} onClose={() => setSectionDialog(null)} onSaved={refresh} />
    </div>
  );
}

function SectionDialog({ testId, state, nextPosition, onClose, onSaved }: { testId: string; state: { section?: Section } | null; nextPosition: number; onClose: () => void; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: async (v: { title: string; instructions: string }) => {
      if (state?.section) unwrap(await sb().from('test_sections').update({ title: v.title, instructions: v.instructions || null }).eq('id', state.section.id));
      else unwrap(await sb().from('test_sections').insert({ test_id: testId, title: v.title, instructions: v.instructions || null, position: nextPosition }));
    },
    onSuccess: () => { onSaved(); onClose(); },
    onError: (e) => toastError(e),
  });
  return (
    <Dialog open={!!state} onClose={onClose} title={state?.section ? 'Rename section' : 'New section'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="sec-form" disabled={save.isPending}>Save section</Button></>}>
      <form id="sec-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); save.mutate({ title: String(fd.get('title')).trim(), instructions: String(fd.get('instructions')).trim() }); }}>
        <Field label="Title" htmlFor="sec-title"><Input id="sec-title" name="title" required defaultValue={state?.section?.title ?? ''} placeholder="Part A — Objective" autoFocus /></Field>
        <Field label="Instructions for students (optional)" htmlFor="sec-ins"><Input id="sec-ins" name="instructions" defaultValue={state?.section?.instructions ?? ''} placeholder="Answer all questions." /></Field>
      </form>
    </Dialog>
  );
}
