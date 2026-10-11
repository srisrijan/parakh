'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { detectFormat, type ImportError, type ImportFormat, parseImport, TYPE_LABEL } from '@parakh/core';
import {
  Badge, Button, buttonVariants, Card, Field, Notice, PageHeader, Select, Table, TBody, Td, Textarea, Th, THead, Tr,
} from '@parakh/ui';
import { folderPath, useFolders } from '@/components/folders/use-folders';
import { sb, toastError, unwrap } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';

const SAMPLES: Record<ImportFormat, string> = {
  aiken: `Which algorithm can cause the convoy effect?
A. FCFS
B. Round Robin
C. SJF
ANSWER: A`,
  gift: `::Q1:: Which algorithm can cause the convoy effect? { =FCFS ~Round Robin ~SJF }

Round Robin is preemptive. {T}

FCFS average wait for bursts 24, 3, 3 (ms)? {#17}`,
  csv: `type,stem,option_a,option_b,option_c,option_d,correct,marks,difficulty,topic
mcq_single,Which algorithm can cause the convoy effect?,FCFS,Round Robin,SJF,,A,1,easy,Scheduling
mcq_multi,Which are preemptive?,Round Robin,FCFS,SRTF,,A;C,2,medium,Scheduling
numeric,FCFS average wait for bursts 24 3 3 (ms)?,,,,,17,2,medium,Metrics`,
};

export function ImportView() {
  const qc = useQueryClient();
  const folders = useFolders();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [filename, setFilename] = useState('pasted.txt');
  const [format, setFormat] = useState<ImportFormat | 'auto'>('auto');
  const [folder, setFolder] = useState('');
  const [result, setResult] = useState<{ import_id: string; succeeded: number; failed: number } | null>(null);

  const fmt: ImportFormat = format === 'auto' ? detectFormat(filename, text) : format;
  const parsed = useMemo(() => (text.trim() ? parseImport(fmt, text) : null), [fmt, text]);

  const serverErrors = useQuery({
    queryKey: ['import-errors', result?.import_id],
    enabled: !!result?.failed,
    queryFn: async () => unwrap(await sb().from('question_import_errors').select('line_number, raw_line, error_code, message, hint').eq('import_id', result!.import_id).order('line_number')) as ImportError[],
  });

  const recent = useQuery({
    queryKey: ['imports'],
    queryFn: async () => unwrap(await sb().from('question_imports').select('id, filename, format, succeeded_count, failed_count, created_at').order('created_at', { ascending: false }).limit(8)),
  });

  const commit = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('commit_question_import', {
      p_format: fmt, p_filename: filename, p_raw_text: text, p_folder_id: (folder || null) as string,
      p_questions: parsed!.questions as never, p_errors: parsed!.errors as never,
    })) as { import_id: string; succeeded: number; failed: number },
    onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ['questions'] }); qc.invalidateQueries({ queryKey: ['imports'] }); },
    onError: (e) => toastError(e, 'Import failed'),
  });

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return toastError({ message: 'That file is over 2 MB. Split it into smaller files.' });
    setFilename(f.name);
    setText(await f.text());
    setResult(null);
  }

  return (
    <>
      <PageHeader title="Import questions" eyebrow={<Link href="/teacher/questions" className="hover:underline">Question bank</Link>}
        description="Bring in Aiken, GIFT or CSV. Lines that can't be imported are quoted back with their line number and a fix." />

      {result ? (
        <div className="space-y-4">
          <Notice tone="strong" icon={<CheckCircle2 />}>
            <p className="font-medium">{result.succeeded} question{result.succeeded === 1 ? '' : 's'} imported{folder && folders.data ? ` into ${folderPath(folders.data, folder)}` : ''}.</p>
            {result.failed ? <p className="mt-0.5 text-muted-foreground">{result.failed} could not be imported — they are listed below.</p> : null}
          </Notice>
          {result.failed ? <ErrorTable errors={serverErrors.data ?? parsed?.errors ?? []} /> : null}
          <div className="flex gap-2">
            <Link href="/teacher/questions" className={buttonVariants()}>Open the bank</Link>
            <Button variant="outline" onClick={() => { setResult(null); setText(''); setFilename('pasted.txt'); }}>Import another file</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => fileRef.current?.click()}><FileUp aria-hidden /> Choose a file</Button>
              <input ref={fileRef} type="file" hidden accept=".txt,.gift,.csv,.aiken" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
              <span className="text-sm text-muted-foreground">or paste below{filename !== 'pasted.txt' ? ` · ${filename}` : ''}</span>
            </div>
            <Textarea value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} rows={14} spellCheck={false} className="font-mono text-[13px]"
              placeholder={SAMPLES[fmt]} aria-label="Questions to import" />

            {parsed ? (
              <>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="inline-flex items-center gap-1.5 font-medium"><CheckCircle2 className="size-4" aria-hidden /> {parsed.questions.length} ready to import</span>
                  {parsed.errors.length ? <span className="inline-flex items-center gap-1.5"><TriangleAlert className="size-4" aria-hidden /> {parsed.errors.length} need fixing</span> : null}
                </div>
                {parsed.errors.length ? <ErrorTable errors={parsed.errors} /> : null}
                {parsed.questions.length ? (
                  <details className="rounded-lg border bg-card">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Preview the {parsed.questions.length} questions</summary>
                    <ol className="divide-y border-t">
                      {parsed.questions.slice(0, 200).map((q) => (
                        <li key={q.line} className="flex gap-3 px-4 py-2 text-sm">
                          <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">L{q.line}</span>
                          <span className="min-w-0 flex-1 truncate">{q.draft.stem}</span>
                          <Badge variant="muted">{TYPE_LABEL[q.draft.type]}</Badge>
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null}
              </>
            ) : null}
          </div>

          <Card className="h-fit space-y-4 p-4">
            <Field label="Format" htmlFor="fmt" hint={format === 'auto' ? `Detected: ${fmt.toUpperCase()}` : undefined}>
              <Select id="fmt" value={format} onChange={(e) => setFormat(e.target.value as ImportFormat | 'auto')}>
                <option value="auto">Detect automatically</option><option value="aiken">Aiken</option><option value="gift">GIFT</option><option value="csv">CSV</option>
              </Select>
            </Field>
            <Field label="Put questions in" htmlFor="ifolder">
              <Select id="ifolder" value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="">No folder</option>
                {(folders.data ?? []).map((f) => <option key={f.id} value={f.id}>{folderPath(folders.data!, f.id)}</option>)}
              </Select>
            </Field>
            <Button className="w-full" disabled={!parsed?.questions.length || commit.isPending} onClick={() => commit.mutate()}>
              Import {parsed?.questions.length ?? 0} question{parsed?.questions.length === 1 ? '' : 's'}
            </Button>
            {parsed?.errors.length ? <p className="text-xs text-muted-foreground">Lines with problems are skipped and saved to this import’s error list. Fix them and import again any time.</p> : null}
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Format example</summary>
              <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{SAMPLES[fmt]}</pre>
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => setText(SAMPLES[fmt])}>Use this example</Button>
            </details>
          </Card>
        </div>
      )}

      {recent.data?.length ? (
        <section className="mt-10">
          <h2 className="font-display mb-3 text-lg font-medium">Recent imports</h2>
          <div className="rounded-lg border bg-card">
            <Table>
              <THead><Tr><Th>File</Th><Th>Format</Th><Th className="text-right">Imported</Th><Th className="text-right">Skipped</Th><Th>When</Th></Tr></THead>
              <TBody>
                {recent.data.map((r) => (
                  <Tr key={r.id}>
                    <Td className="max-w-64 truncate">{r.filename}</Td><Td className="font-mono text-xs uppercase">{r.format}</Td>
                    <Td className="text-right tabular-nums">{r.succeeded_count}</Td><Td className="text-right tabular-nums">{r.failed_count}</Td>
                    <Td className="text-muted-foreground">{fmtDateTime(r.created_at)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        </section>
      ) : null}
    </>
  );
}

function ErrorTable({ errors }: { errors: ImportError[] }) {
  return (
    <div className="rounded-lg border border-foreground bg-card">
      <div className="border-b px-4 py-2.5 text-sm font-medium">{errors.length} line{errors.length === 1 ? '' : 's'} to fix</div>
      <Table>
        <THead><Tr><Th className="w-16">Line</Th><Th>What we found</Th><Th>Problem</Th><Th>How to fix</Th></Tr></THead>
        <TBody>
          {errors.map((e, i) => (
            <Tr key={i}>
              <Td className="font-mono text-xs tabular-nums">{e.line_number}</Td>
              <Td className="max-w-56"><code className="block truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs" title={e.raw_line}>{e.raw_line || '—'}</code></Td>
              <Td className="font-medium">{e.message}</Td>
              <Td className="text-muted-foreground">{e.hint}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
