'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Checkbox, cn, Dialog, EmptyState, Field, Input, Placeholder, Select, Switch, Table, TBody, Td, Th, THead, toast, Tr } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import type { TestFull } from './use-test';

const SCOPES = [
  { value: 'assigned', label: 'Assigned sections', hint: 'Only students enrolled in the sections you tick below.' },
  { value: 'institution', label: 'My institution', hint: 'Any student at your institution who has the link.' },
  { value: 'link', label: 'Anyone with the link', hint: 'Any signed-in student who opens the link.' },
] as const;

type SectionRow = { id: string; name: string; term: string | null; courses: { code: string | null; name: string } | null; enrollments: { count: number }[] };

export function AudienceTab({ test }: { test: TestFull }) {
  const qc = useQueryClient();
  const locked = test.status !== 'draft';
  const sections = useQuery({
    queryKey: ['sections-all'],
    queryFn: async () => unwrap(await sb().from('class_sections').select('id, name, term, courses(code, name), enrollments(count)').order('name')) as unknown as SectionRow[],
  });
  const audiences = useQuery({
    queryKey: ['test', test.id, 'audiences'],
    queryFn: async () => new Set((unwrap(await sb().from('test_audiences').select('section_id').eq('test_id', test.id)) ?? []).map((r) => r.section_id)),
  });

  const scope = useMutation({
    mutationFn: async (v: TestFull['access_scope']) => unwrap(await sb().from('tests').update({ access_scope: v }).eq('id', test.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['test', test.id] }),
    onError: (e) => toastError(e),
  });
  const toggle = useMutation({
    mutationFn: async (v: { section_id: string; on: boolean }) =>
      v.on ? unwrap(await sb().from('test_audiences').insert({ test_id: test.id, section_id: v.section_id }))
           : unwrap(await sb().from('test_audiences').delete().eq('test_id', test.id).eq('section_id', v.section_id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['test', test.id] }),
    onError: (e) => toastError(e),
  });

  const link = typeof window !== 'undefined' ? `${window.location.origin}/exam/${test.id}` : `/exam/${test.id}`;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-8">
        <fieldset>
          <legend className="font-display mb-3 text-lg font-medium">Who can take it</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {SCOPES.map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={test.access_scope === s.value} disabled={locked} onClick={() => scope.mutate(s.value)}
                className={cn('cursor-pointer rounded-md border p-3 text-left disabled:cursor-not-allowed disabled:opacity-70', test.access_scope === s.value ? 'border-foreground ring-1 ring-foreground' : 'border-input hover:bg-accent')}>
                <span className="block text-sm font-medium">{s.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{s.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <section>
          <h3 className="font-display mb-1 text-lg font-medium">Sections</h3>
          <p className="mb-3 text-sm text-muted-foreground">{test.access_scope === 'assigned' ? 'Tick every section that should sit this test.' : 'Ticked sections see the test on their dashboard. Others can still open it from the link.'}</p>
          {sections.isPending || audiences.isPending ? <Placeholder className="h-32" /> : !sections.data?.length ? (
            <EmptyState title="No sections yet">Create a course and section under Classes, then come back to assign it.</EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {sections.data.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                    <Checkbox checked={audiences.data!.has(s.id)} disabled={locked} onChange={(e) => toggle.mutate({ section_id: s.id, on: e.target.checked })} />
                    <span className="flex-1 text-sm"><span className="font-medium">{s.courses?.code ? `${s.courses.code} · ` : ''}{s.name}</span>{s.term ? <span className="text-muted-foreground"> · {s.term}</span> : null}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{s.enrollments[0]?.count ?? 0} students</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {locked ? <p className="mt-2 text-xs text-muted-foreground">Audience is locked while published.</p> : null}
        </section>

        <Accommodations test={test} sectionIds={[...(audiences.data ?? [])]} />
      </div>

      <aside>
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-medium">Link for students</h3>
          <code className="block rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">{link}</code>
          <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(link); toast('Link copied'); }}><Copy aria-hidden /> Copy link</Button>
          <p className="text-xs text-muted-foreground">Students sign in, see the pre-flight screen, and start when they’re ready. The link works once the test is published.</p>
        </Card>
      </aside>
    </div>
  );
}

type Acc = { id: string; student_id: string; extra_time_seconds: number; time_multiplier: number; extra_attempts: number; skip_password: boolean; note: string | null; profiles: { full_name: string | null; roll_number: string | null } | null };

function Accommodations({ test, sectionIds }: { test: TestFull; sectionIds: string[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ['test', test.id, 'accommodations'],
    queryFn: async () => unwrap(await sb().from('test_accommodations').select('id, student_id, extra_time_seconds, time_multiplier, extra_attempts, skip_password, note, profiles!test_accommodations_student_id_fkey(full_name, roll_number)').eq('test_id', test.id)) as unknown as Acc[],
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('test_accommodations').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['test', test.id, 'accommodations'] }),
    onError: (e) => toastError(e),
  });
  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-medium">Accommodations</h3>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus aria-hidden /> Add</Button>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">Extra time or attempts for individual students. Applied automatically when they start — nothing changes on their screen except the time they get.</p>
      {list.isPending ? <Placeholder className="h-20" /> : !list.data?.length ? (
        <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No accommodations.</p>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <THead><Tr><Th>Student</Th><Th>Time</Th><Th className="text-right">Extra attempts</Th><Th>Password</Th><Th>Note</Th><Th /></Tr></THead>
            <TBody>
              {list.data.map((a) => (
                <Tr key={a.id}>
                  <Td>{a.profiles?.full_name ?? 'Student'}<span className="ml-2 font-mono text-xs text-muted-foreground">{a.profiles?.roll_number}</span></Td>
                  <Td className="tabular-nums">{[Number(a.time_multiplier) > 1 ? `×${Number(a.time_multiplier)}` : null, a.extra_time_seconds ? `+${Math.round(a.extra_time_seconds / 60)} min` : null].filter(Boolean).join(' ') || '—'}</Td>
                  <Td className="text-right tabular-nums">{a.extra_attempts || '—'}</Td>
                  <Td>{a.skip_password ? 'Not needed' : '—'}</Td>
                  <Td className="max-w-40 truncate text-muted-foreground">{a.note ?? ''}</Td>
                  <Td className="text-right"><Button variant="ghost" size="icon-sm" aria-label="Remove accommodation" onClick={() => remove.mutate(a.id)}><Trash2 aria-hidden /></Button></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
      <AccommodationDialog test={test} sectionIds={sectionIds} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

function AccommodationDialog({ test, sectionIds, open, onClose }: { test: TestFull; sectionIds: string[]; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [student, setStudent] = useState('');
  const [mode, setMode] = useState<'percent' | 'minutes'>('percent');
  const [amount, setAmount] = useState(25);
  const [attempts, setAttempts] = useState(0);
  const [skip, setSkip] = useState(false);
  const [note, setNote] = useState('');
  const students = useQuery({
    queryKey: ['students-in', sectionIds.sort().join(',')],
    enabled: open,
    queryFn: async () => {
      let q = sb().from('enrollments').select('student_id, profiles(full_name, roll_number)').eq('status', 'active');
      if (sectionIds.length) q = q.in('section_id', sectionIds);
      const rows = unwrap(await q) as unknown as { student_id: string; profiles: { full_name: string | null; roll_number: string | null } | null }[];
      const seen = new Map<string, { id: string; label: string }>();
      rows.forEach((r) => seen.set(r.student_id, { id: r.student_id, label: `${r.profiles?.roll_number ? r.profiles.roll_number + ' · ' : ''}${r.profiles?.full_name ?? 'Student'}` }));
      return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const { data } = await sb().auth.getUser();
      unwrap(await sb().from('test_accommodations').upsert({
        test_id: test.id, student_id: student, created_by: data.user?.id,
        time_multiplier: mode === 'percent' ? 1 + amount / 100 : 1, extra_time_seconds: mode === 'minutes' ? amount * 60 : 0,
        extra_attempts: attempts, skip_password: skip, note: note || null,
      }, { onConflict: 'test_id,student_id' }));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['test', test.id, 'accommodations'] }); toast('Accommodation saved'); onClose(); },
    onError: (e) => toastError(e),
  });
  return (
    <Dialog open={open} onClose={onClose} title="Add an accommodation" description="Saved per student for this test only."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!student || save.isPending} onClick={() => save.mutate()}>Save accommodation</Button></>}>
      <div className="space-y-4">
        <Field label="Student" htmlFor="acc-st">
          <Select id="acc-st" value={student} onChange={(e) => setStudent(e.target.value)}>
            <option value="">Choose a student…</option>
            {(students.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </Field>
        <Field label="Extra time" htmlFor="acc-amt" hint={test.duration_seconds ? `Base duration ${Math.round(test.duration_seconds / 60)} min → ${mode === 'percent' ? Math.round((test.duration_seconds / 60) * (1 + amount / 100)) : Math.round(test.duration_seconds / 60) + amount} min for this student.` : 'This test has no duration, so extra time has no effect.'}>
          <div className="flex gap-2">
            <Input id="acc-amt" type="number" min={0} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} className="w-28 font-mono" />
            <Select aria-label="Unit" value={mode} onChange={(e) => setMode(e.target.value as 'percent' | 'minutes')} className="w-40">
              <option value="percent">% more time</option><option value="minutes">extra minutes</option>
            </Select>
          </div>
        </Field>
        <Field label="Extra attempts" htmlFor="acc-att"><Input id="acc-att" type="number" min={0} max={10} value={attempts} onChange={(e) => setAttempts(Math.max(0, Number(e.target.value)))} className="w-28 font-mono" /></Field>
        <Switch checked={skip} onChange={setSkip} label="Doesn't need the exam password" />
        <Field label="Private note (optional)" htmlFor="acc-note" hint="Only you see this."><Input id="acc-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
