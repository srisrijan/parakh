'use client';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EDITABLE_TYPES, type QuestionType, TYPE_LABEL } from '@parakh/core';
import { Button, Checkbox, Dialog, Input, Placeholder, Select, toast } from '@parakh/ui';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { sb, toastError, unwrap } from '@/lib/db';
import type { TestFull } from './use-test';

export function AddQuestionsSheet({ test, sectionId, open, onClose, onAdded, existing }: {
  test: TestFull; sectionId: string | null; open: boolean; onClose: () => void; onAdded: () => void; existing: Set<string>;
}) {
  const folders = useFolders();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [type, setType] = useState('');
  const [folder, setFolder] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (!open) setPicked([]); }, [open]);

  const list = useQuery({
    queryKey: ['questions', 'picker', dq, type, folder],
    enabled: open,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let s = sb().from('questions').select('id, stem, type, topic, default_marks').eq('is_active', true).eq('is_latest', true).order('created_at', { ascending: false }).limit(200);
      if (dq) s = s.ilike('stem', `%${dq}%`);
      if (type) s = s.eq('type', type as QuestionType);
      if (folder) s = s.eq('folder_id', folder);
      return unwrap(await s);
    },
  });

  const add = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('add_questions_to_test', { p_test_id: test.id, p_question_ids: picked, p_section_id: (sectionId ?? undefined) as string })) as number,
    onSuccess: (n) => { toast(`${n} question${n === 1 ? '' : 's'} added`); onAdded(); onClose(); },
    onError: (e) => toastError(e),
  });

  const rows = (list.data ?? []).filter((r) => !existing.has(r.id));
  return (
    <Dialog open={open} onClose={onClose} side="right" title="Add questions" description="Pick from your bank. Questions already on this paper are hidden."
      footer={<><span className="mr-auto self-center text-sm text-muted-foreground tabular-nums">{picked.length} selected</span><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!picked.length || add.isPending} onClick={() => add.mutate()}><Plus aria-hidden /> Add {picked.length || ''} to paper</Button></>}>
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search question text" className="pl-9" aria-label="Search question text" autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>{EDITABLE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </Select>
          <Select aria-label="Folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">All folders</option>{(folders.data ?? []).map((f) => <option key={f.id} value={f.id}>{folderPath(folders.data!, f.id)}</option>)}
          </Select>
        </div>
        {list.isPending ? <Placeholder className="h-64" /> : !rows.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No matching questions. <Link href="/teacher/questions/new" className="font-medium text-foreground underline">Write one</Link>.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {rows.map((r) => (
              <li key={r.id}>
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-accent/50">
                  <Checkbox className="mt-0.5" checked={picked.includes(r.id)} onChange={() => setPicked((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm">{r.stem}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{TYPE_LABEL[r.type]}{r.topic ? ` · ${r.topic}` : ''} · {Number(r.default_marks)} mark{Number(r.default_marks) === 1 ? '' : 's'}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
