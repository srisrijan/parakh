'use client';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, BookOpen, FileUp, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { EDITABLE_TYPES, TYPE_LABEL, type QuestionType } from '@parakh/core';
import {
  Badge, Button, buttonVariants, Checkbox, Dialog, EmptyState, Input, PageHeader, Placeholder, Select, Table, TBody, Td, Th, THead, toast, Tr,
} from '@parakh/ui';
import { FolderTree } from '@/components/folders/folder-tree';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { sb, TEST_COLUMNS, toastError, unwrap } from '@/lib/db';
import { fmtNum } from '@/lib/format';

const PAGE = 50;
const DIFFICULTY: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
type Row = { id: string; stem: string; type: QuestionType; difficulty: string; bloom: string | null; topic: string | null; default_marks: number; version: number; source: string; folder_id: string | null; tags: string[] };

export function BankView() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const folders = useFolders();
  const [folder, setFolder] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [bloom, setBloom] = useState('');
  const [source, setSource] = useState('');
  const [topic, setTopic] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [addTo, setAddTo] = useState(false);
  const targetTest = params.get('addTo');

  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(0); }, [debounced, type, difficulty, bloom, source, topic, folder]);

  const list = useQuery({
    queryKey: ['questions', { folder, debounced, type, difficulty, bloom, source, topic, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let s = sb().from('questions').select('id, stem, type, difficulty, bloom, topic, default_marks, version, source, folder_id, tags', { count: 'exact' })
        .eq('is_active', true).eq('is_latest', true).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (folder) s = s.eq('folder_id', folder);
      if (debounced) s = s.ilike('stem', `%${debounced.replace(/[%_]/g, (m) => '\\' + m)}%`);
      if (type) s = s.eq('type', type as QuestionType);
      if (difficulty) s = s.eq('difficulty', difficulty as 'easy');
      if (bloom) s = s.eq('bloom', bloom as 'apply');
      if (source) s = s.eq('source', source as 'manual');
      if (topic) s = s.eq('topic', topic);
      const r = await s;
      if (r.error) throw r.error;
      return { rows: r.data as Row[], count: r.count ?? 0 };
    },
  });

  const topics = useQuery({
    queryKey: ['question-topics'],
    queryFn: async () => [...new Set((unwrap(await sb().from('questions').select('topic').eq('is_latest', true).not('topic', 'is', null)) ?? []).map((r) => r.topic as string))].sort(),
  });

  const archive = useMutation({
    mutationFn: async (ids: string[]) => { for (const id of ids) unwrap(await sb().rpc('archive_question', { p_question_id: id })); },
    onSuccess: (_, ids) => { qc.invalidateQueries({ queryKey: ['questions'] }); setSelected(new Set()); toast(`${ids.length} question${ids.length === 1 ? '' : 's'} archived`, { description: 'Archived questions stay on any paper that already uses them.' }); },
    onError: (e) => toastError(e),
  });

  const moveTo = useMutation({
    mutationFn: async (v: { ids: string[]; folder_id: string | null }) => unwrap(await sb().from('questions').update({ folder_id: v.folder_id }).in('id', v.ids)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['questions'] }); toast('Moved'); },
    onError: (e) => toastError(e),
  });

  const rows = list.data?.rows ?? [];
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const filtersOn = !!(debounced || type || difficulty || bloom || source || topic);
  const clearFilters = () => { setQ(''); setType(''); setDifficulty(''); setBloom(''); setSource(''); setTopic(''); };
  const pages = Math.max(1, Math.ceil((list.data?.count ?? 0) / PAGE));

  return (
    <>
      <PageHeader
        title="Question bank"
        description="Every question you write, import or accept from the review queue, ready to drop into a paper."
        actions={<>
          <Link href="/teacher/questions/generate" className={buttonVariants({ variant: 'outline' })}>Generate from material</Link>
          <Link href="/teacher/questions/import" className={buttonVariants({ variant: 'outline' })}><FileUp aria-hidden /> Import</Link>
          <Link href="/teacher/questions/new" className={buttonVariants()}><Plus aria-hidden /> New question</Link>
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <div className="lg:hidden">
          <Select aria-label="Folder" value={folder ?? ''} onChange={(e) => setFolder(e.target.value || null)}>
            <option value="">All questions</option>
            {(folders.data ?? []).map((f) => <option key={f.id} value={f.id}>{folderPath(folders.data!, f.id)}</option>)}
          </Select>
        </div>
        <div className="hidden lg:block lg:border-r lg:pr-4">
          <FolderTree selected={folder} onSelect={setFolder} allLabel="All questions" onDropItem={(fid, id) => moveTo.mutate({ ids: selected.has(id) ? [...selected] : [id], folder_id: fid })} />
        </div>
        <section className="min-w-0 space-y-3" aria-label="Questions">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            <div className="relative col-span-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search question text" aria-label="Search question text" className="pl-9" />
            </div>
            <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
              {EDITABLE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
            <Select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">Any difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </Select>
            <Select aria-label="Bloom level" value={bloom} onChange={(e) => setBloom(e.target.value)}>
              <option value="">Any Bloom</option>
              {['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'].map((b) => <option key={b} value={b}>{b[0]!.toUpperCase() + b.slice(1)}</option>)}
            </Select>
            <Select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">Any topic</option>
              {(topics.data ?? []).map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <Select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Any source</option><option value="manual">Written</option><option value="imported">Imported</option><option value="ai_generated">AI generated</option>
            </Select>
          </div>

          {selected.size ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-foreground bg-card px-3 py-2 text-sm">
              <span className="font-medium tabular-nums">{selected.size} selected</span>
              <Button size="sm" onClick={() => setAddTo(true)}><Plus aria-hidden /> Add to test</Button>
              <Select aria-label="Move selected to folder" className="w-48" value="" onChange={(e) => { if (e.target.value) moveTo.mutate({ ids: [...selected], folder_id: e.target.value === '-' ? null : e.target.value }); }}>
                <option value="">Move to folder…</option>
                <option value="-">No folder</option>
                {(folders.data ?? []).map((f) => <option key={f.id} value={f.id}>{folderPath(folders.data!, f.id)}</option>)}
              </Select>
              <Button size="sm" variant="ghost" onClick={() => archive.mutate([...selected])}><Archive aria-hidden /> Archive</Button>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          ) : null}

          {list.isPending ? <Placeholder className="h-96" /> : list.isError ? (
            <EmptyState title="Couldn't load questions">Check your connection and reload.</EmptyState>
          ) : !rows.length ? (
            filtersOn || folder ? (
              <EmptyState icon={<Search />} title="No questions match"
                action={filtersOn ? <Button variant="outline" onClick={clearFilters}>Clear filters</Button> : undefined}>
                {filtersOn ? 'Try a shorter search or clear a filter.' : 'This folder is empty. Drag questions onto it, or use “Move to folder” after selecting some.'}
              </EmptyState>
            ) : (
              <EmptyState icon={<BookOpen />} title="Write or import your first question"
                action={<><Link href="/teacher/questions/new" className={buttonVariants()}><Plus aria-hidden /> New question</Link><Link href="/teacher/questions/import" className={buttonVariants({ variant: 'outline' })}><FileUp aria-hidden /> Import a file</Link></>}>
                Seven question types are ready: single and multiple choice, true/false, fill in the blank, numeric, short and long answer. Import Aiken, GIFT or CSV to bring in a whole set.
              </EmptyState>
            )
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <THead>
                  <Tr>
                    <Th className="w-10"><Checkbox aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected((s) => { const n = new Set(s); rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id))); return n; })} /></Th>
                    <Th>Question</Th><Th className="hidden md:table-cell">Type</Th><Th className="hidden sm:table-cell">Difficulty</Th><Th className="hidden xl:table-cell">Topic</Th><Th className="text-right">Marks</Th>
                  </Tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <Tr key={r.id} className="cursor-pointer hover:bg-accent/40" draggable onDragStart={(e) => e.dataTransfer.setData('application/x-parakh-item', r.id)}
                      onClick={(e) => { if ((e.target as HTMLElement).closest('input,button,a')) return; router.push(`/teacher/questions/${r.id}`); }}>
                      <Td><Checkbox aria-label="Select question" checked={selected.has(r.id)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} /></Td>
                      <Td className="w-full max-w-[32rem]">
                        <Link href={`/teacher/questions/${r.id}`} className="line-clamp-2 hover:underline">{r.stem}</Link>
                        <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                          <span className="md:hidden">{TYPE_LABEL[r.type]}</span>
                          <span className="sm:hidden">{DIFFICULTY[r.difficulty] ?? r.difficulty}</span>
                          {r.topic ? <span className="xl:hidden">{r.topic}</span> : null}
                          {r.version > 1 ? <span>v{r.version}</span> : null}
                          {r.source === 'imported' ? <span>Imported</span> : r.source === 'ai_generated' ? <span>AI generated</span> : null}
                          {!folder && r.folder_id && folders.data ? <span className="truncate">{folderPath(folders.data, r.folder_id)}</span> : null}
                        </span>
                      </Td>
                      <Td className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{TYPE_LABEL[r.type]}</Td>
                      <Td className="hidden sm:table-cell"><Badge variant={r.difficulty === 'hard' ? 'strong' : r.difficulty === 'easy' ? 'muted' : 'outline'}>{DIFFICULTY[r.difficulty] ?? r.difficulty}</Badge></Td>
                      <Td className="hidden max-w-44 truncate text-muted-foreground xl:table-cell" title={r.topic ?? undefined}>{r.topic ?? '—'}</Td>
                      <Td className="text-right font-mono tabular-nums">{fmtNum(r.default_marks)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
              <div className="flex items-center justify-between border-t px-3 py-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">{list.data!.count} question{list.data!.count === 1 ? '' : 's'}{filtersOn ? (list.data!.count === 1 ? ' matches' : ' match') : ''}</span>
                  {filtersOn ? <Button size="sm" variant="link" onClick={clearFilters}>Clear filters</Button> : null}
                </span>
                {pages > 1 ? (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                    <span className="tabular-nums">{page + 1} / {pages}</span>
                    <Button size="sm" variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </div>
      <AddToTestDialog open={addTo} ids={[...selected]} preselect={targetTest} onClose={() => setAddTo(false)} onDone={() => setSelected(new Set())} />
    </>
  );
}

function AddToTestDialog({ open, ids, preselect, onClose, onDone }: { open: boolean; ids: string[]; preselect: string | null; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const tests = useQuery({
    queryKey: ['tests', 'drafts'],
    enabled: open,
    queryFn: async () => unwrap(await sb().from('tests').select(TEST_COLUMNS).eq('status', 'draft').order('updated_at', { ascending: false })) as unknown as { id: string; title: string }[],
  });
  const [testId, setTestId] = useState('');
  const chosen = testId || preselect || tests.data?.[0]?.id || '';
  const add = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('add_questions_to_test', { p_test_id: chosen, p_question_ids: ids })) as number,
    onSuccess: (n) => {
      toast(n ? `${n} question${n === 1 ? '' : 's'} added` : 'Already on that paper', { description: n < ids.length && n ? `${ids.length - n} were already on it.` : undefined });
      onDone(); onClose(); router.push(`/teacher/tests/${chosen}`);
    },
    onError: (e) => toastError(e),
  });
  const titles = useMemo(() => tests.data ?? [], [tests.data]);
  return (
    <Dialog open={open} onClose={onClose} title={`Add ${ids.length} question${ids.length === 1 ? '' : 's'} to a test`} description="Only draft tests can change. Questions go to the end of the paper."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!chosen || add.isPending} onClick={() => add.mutate()}>Add to test</Button></>}>
      {tests.isPending ? <Placeholder className="h-10" /> : !titles.length ? (
        <p className="text-sm text-muted-foreground">You have no draft tests. <Link href="/teacher/tests?new=1" className="font-medium text-foreground underline">Create one</Link> first.</p>
      ) : (
        <Select aria-label="Test" value={chosen} onChange={(e) => setTestId(e.target.value)}>
          {titles.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </Select>
      )}
    </Dialog>
  );
}
