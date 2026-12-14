'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, KeyRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { describeSchedule } from '@parakh/core';
import { Button, Card, Field, Input, Notice, Select, Switch, Textarea, toast } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import type { TestFull } from './use-test';

// D-05: after publishing, only these stay editable.
const OPEN_AFTER_PUBLISH = new Set(['closes_at', 'results_visibility', 'show_correct_answers', 'show_explanations']);

type Form = Omit<TestFull, 'id' | 'owner_id' | 'institution_id' | 'status' | 'total_marks' | 'published_at' | 'updated_at' | 'require_password'>;

export function SettingsTab({ test }: { test: TestFull }) {
  const qc = useQueryClient();
  const locked = test.status !== 'draft';
  const [f, setF] = useState<Form>(() => {
    const { id: _a, owner_id: _b, institution_id: _c, status: _d, total_marks: _e, published_at: _g, updated_at: _h, require_password: _i, ...rest } = test;
    return rest;
  });
  const [dirty, setDirty] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((cur) => ({ ...cur, [k]: v })); setDirty(true); };
  const can = (k: keyof Form) => !locked || OPEN_AFTER_PUBLISH.has(k);

  const courses = useQuery({ queryKey: ['courses-min'], queryFn: async () => unwrap(await sb().from('courses').select('id, code, name').order('name')) });
  const profiles = useQuery({ queryKey: ['proctoring-profiles'], queryFn: async () => unwrap(await sb().from('proctoring_profiles').select('id, name').order('name')) });

  const save = useMutation({
    mutationFn: async () => {
      const patch: Record<string, unknown> = {};
      (Object.keys(f) as (keyof Form)[]).forEach((k) => { if (can(k) && f[k] !== test[k]) patch[k] = f[k]; });
      if (!Object.keys(patch).length) return;
      unwrap(await sb().from('tests').update(patch as never).eq('id', test.id));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['test', test.id] }); setDirty(false); toast('Settings saved'); },
    onError: (e: { code?: string; message?: string }) => toastError(e.code === '23514' ? { message: 'Closing time must be after opening time.' } : e),
  });

  const preview = useMemo(() => describeSchedule({
    opens_at: f.opens_at, closes_at: f.closes_at, duration_seconds: f.duration_seconds,
    late_entry_cutoff_sec: f.late_entry_cutoff_sec, submit_grace_sec: f.submit_grace_sec, max_attempts: f.max_attempts,
  }, { now: new Date() }), [f.opens_at, f.closes_at, f.duration_seconds, f.late_entry_cutoff_sec, f.submit_grace_sec, f.max_attempts]);

  const num = (v: string) => (v === '' ? 0 : Math.max(0, Math.round(Number(v))));
  return (
    <form className="grid gap-6 lg:grid-cols-[1fr_20rem]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="min-w-0 space-y-8">
        {locked ? <Notice tone="strong">This test is published. You can still move the closing time and change how results are shown; everything else is locked so every student sits the same paper.</Notice> : null}

        <Group title="About">
          <Field label="Title" htmlFor="s-title"><Input id="s-title" value={f.title} disabled={!can('title')} onChange={(e) => set('title', e.target.value)} required /></Field>
          <Field label="Course" htmlFor="s-course">
            <Select id="s-course" value={f.course_id ?? ''} disabled={!can('course_id')} onChange={(e) => set('course_id', e.target.value || null)}>
              <option value="">No course</option>{(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Description" htmlFor="s-desc" hint="Shown on the student's test card."><Input id="s-desc" value={f.description ?? ''} disabled={!can('description')} onChange={(e) => set('description', e.target.value || null)} /></Field>
          <Field label="Instructions" htmlFor="s-ins" hint="Shown on the pre-flight screen before students start."><Textarea id="s-ins" rows={3} value={f.instructions ?? ''} disabled={!can('instructions')} onChange={(e) => set('instructions', e.target.value || null)} /></Field>
        </Group>

        <Group title="Timing">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens" htmlFor="s-open" hint="Leave empty to open as soon as it's published.">
              <Input id="s-open" type="datetime-local" value={toLocalInput(f.opens_at)} disabled={!can('opens_at')} onChange={(e) => set('opens_at', fromLocalInput(e.target.value))} />
            </Field>
            <Field label="Closes" htmlFor="s-close" hint="Every attempt ends at this time, whatever its duration.">
              <Input id="s-close" type="datetime-local" value={toLocalInput(f.closes_at)} onChange={(e) => set('closes_at', fromLocalInput(e.target.value))} />
            </Field>
            <Field label="Duration (minutes)" htmlFor="s-dur" hint="Empty means no per-student limit.">
              <Input id="s-dur" type="number" min={1} className="font-mono" value={f.duration_seconds ? Math.round(f.duration_seconds / 60) : ''} disabled={!can('duration_seconds')}
                onChange={(e) => set('duration_seconds', e.target.value === '' ? null : Math.max(1, num(e.target.value)) * 60)} />
            </Field>
            <Field label="Late entry closes after (minutes)" htmlFor="s-late" hint="0 lets students start any time the test is open.">
              <Input id="s-late" type="number" min={0} className="font-mono" value={Math.round(f.late_entry_cutoff_sec / 60)} disabled={!can('late_entry_cutoff_sec')} onChange={(e) => set('late_entry_cutoff_sec', num(e.target.value) * 60)} />
            </Field>
            <Field label="Grace for late answers (seconds)" htmlFor="s-grace" hint="Covers a slow network on the final save.">
              <Input id="s-grace" type="number" min={0} max={600} className="font-mono" value={f.submit_grace_sec} disabled={!can('submit_grace_sec')} onChange={(e) => set('submit_grace_sec', num(e.target.value))} />
            </Field>
            <Field label="Attempts per student" htmlFor="s-att">
              <Input id="s-att" type="number" min={1} max={20} className="font-mono" value={f.max_attempts} disabled={!can('max_attempts')} onChange={(e) => set('max_attempts', Math.max(1, num(e.target.value)))} />
            </Field>
          </div>
        </Group>

        <Group title="During the exam">
          <Switch checked={f.allow_free_navigation} disabled={!can('allow_free_navigation')} onChange={(v) => set('allow_free_navigation', v)} label={<>Let students move freely between questions<span className="block text-muted-foreground">Off: forward only, no going back.</span></>} />
          <Switch checked={f.show_palette} disabled={!can('show_palette')} onChange={(v) => set('show_palette', v)} label="Show the question palette" />
          <Switch checked={f.allow_mark_for_review} disabled={!can('allow_mark_for_review')} onChange={(v) => set('allow_mark_for_review', v)} label="Allow “mark for review”" />
          <Switch checked={f.shuffle_questions} disabled={!can('shuffle_questions')} onChange={(v) => set('shuffle_questions', v)} label={<>Shuffle question order<span className="block text-muted-foreground">Fixed per student when they start, so a refresh never reshuffles.</span></>} />
          <Switch checked={f.shuffle_options} disabled={!can('shuffle_options')} onChange={(v) => set('shuffle_options', v)} label="Shuffle answer options" />
          <Field label="Proctoring profile" htmlFor="s-proc" hint="What is recorded during the attempt. Manage profiles under Proctoring.">
            <Select id="s-proc" value={f.proctoring_profile_id ?? ''} disabled={!can('proctoring_profile_id')} onChange={(e) => set('proctoring_profile_id', e.target.value || null)}>
              <option value="">None — record nothing beyond heartbeats</option>
              {(profiles.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        </Group>

        <Group title="Scoring and results">
          <Switch checked={f.negative_marking} disabled={!can('negative_marking')} onChange={(v) => set('negative_marking', v)} label={<>Negative marking<span className="block text-muted-foreground">Wrong answers lose the per-question negative marks set on the paper.</span></>} />
          <Field label="Pass mark (optional)" htmlFor="s-pass">
            <Input id="s-pass" type="number" min={0} step="0.5" className="w-40 font-mono" value={f.passing_marks ?? ''} disabled={!can('passing_marks')} onChange={(e) => set('passing_marks', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          <Field label="When students see their score" htmlFor="s-vis">
            <Select id="s-vis" value={f.results_visibility} onChange={(e) => set('results_visibility', e.target.value as Form['results_visibility'])}>
              <option value="immediate">Straight after submitting</option>
              <option value="after_close">After the test closes</option>
              <option value="manual">After I finish marking</option>
              <option value="never">Never</option>
            </Select>
          </Field>
          <Switch checked={f.show_correct_answers} onChange={(v) => set('show_correct_answers', v)} label="Show correct answers with the results" />
          <Switch checked={f.show_explanations} onChange={(v) => set('show_explanations', v)} label="Show explanations with the results" />
        </Group>

        <div className="sticky bottom-0 -mx-1 flex items-center gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
          <Button type="submit" disabled={!dirty || save.isPending}>Save settings</Button>
          {dirty ? <span className="text-sm text-muted-foreground">Unsaved changes</span> : null}
        </div>
      </div>

      <aside className="space-y-4">
        <Card className="p-4 lg:sticky lg:top-6">
          <h3 className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="size-4" aria-hidden /> What students will experience</h3>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed">{preview.map((s, i) => <li key={i} className={s.startsWith('Warning') ? 'font-medium' : ''}>{s}</li>)}</ul>
          <p className="mt-3 text-xs text-muted-foreground">Times shown in your browser’s time zone. Extra time from accommodations is added per student automatically.</p>
        </Card>
        <PasswordCard test={test} />
      </aside>
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="font-display mb-3 text-lg font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

function PasswordCard({ test }: { test: TestFull }) {
  const qc = useQueryClient();
  const [pw, setPw] = useState('');
  const setPassword = useMutation({
    mutationFn: async (value: string | null) => unwrap(await sb().rpc('set_test_password', { p_test_id: test.id, p_password: (value ?? undefined) as string })),
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['test', test.id] }); setPw(''); toast(v ? 'Password set' : 'Password removed'); },
    onError: (e) => toastError(e),
  });
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4" aria-hidden /> Exam password</h3>
      <p className="text-sm text-muted-foreground">{test.require_password ? 'Students need a password to start. It is stored hashed, so it can’t be shown again.' : 'No password. Anyone allowed to take the test can start it.'}</p>
      {test.status === 'draft' ? (
        <div className="space-y-2">
          <Input value={pw} onChange={(e) => setPw(e.target.value)} placeholder={test.require_password ? 'New password' : 'Set a password'} aria-label="Exam password" className="font-mono" autoComplete="off" />
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={pw.length < 4 || setPassword.isPending} onClick={() => setPassword.mutate(pw)}>{test.require_password ? 'Change' : 'Set password'}</Button>
            {test.require_password ? <Button type="button" size="sm" variant="ghost" onClick={() => setPassword.mutate(null)}>Remove</Button> : null}
          </div>
        </div>
      ) : <p className="text-xs text-muted-foreground">Locked while published.</p>}
    </Card>
  );
}
