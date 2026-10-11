'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Dialog, EmptyState, Field, Input, Notice, PageHeader, Placeholder, Switch, toast } from '@parakh/ui';
import { currentUserId, sb, toastError, unwrap } from '@/lib/db';

type Profile = {
  id: string; name: string; require_fullscreen: boolean; block_copy_paste: boolean; block_context_menu: boolean;
  max_tab_switches: number | null; heartbeat_interval_sec: number;
};
const BLANK: Omit<Profile, 'id'> = { name: '', require_fullscreen: true, block_copy_paste: true, block_context_menu: true, max_tab_switches: 3, heartbeat_interval_sec: 15 };

export function ProctoringView() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<Profile> | null>(null);
  const list = useQuery({
    queryKey: ['proctoring-profiles', 'full'],
    queryFn: async () => unwrap(await sb().from('proctoring_profiles').select('id, name, require_fullscreen, block_copy_paste, block_context_menu, max_tab_switches, heartbeat_interval_sec').order('name')) as Profile[],
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from('proctoring_profiles').delete().eq('id', id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['proctoring-profiles'] }); toast('Profile deleted', { description: 'Tests that used it now record heartbeats only.' }); },
    onError: (e) => toastError(e),
  });

  return (
    <>
      <PageHeader title="Proctoring" description="Profiles decide what is recorded while students sit a test. Attach one to a test under its settings."
        actions={<Button onClick={() => setEdit({ ...BLANK })}><Plus aria-hidden /> New profile</Button>} />
      <Notice className="mb-6 max-w-3xl">
        <p className="font-medium">What a browser can and can’t tell you</p>
        <p className="mt-1 text-muted-foreground">
          Parakh records <em>presence and focus</em> on the exam tab: full-screen exits, switching tabs or apps, copy and paste, and gaps in the connection.
          It cannot see a second screen, a phone, or another person in the room. Reports describe what happened (“left the exam tab 3 times”) and never claim cheating.
          Leaving full screen or the tab gives the student a warning; it never submits their exam for them.
        </p>
      </Notice>
      {list.isPending ? <Placeholder className="h-40" /> : !list.data?.length ? (
        <EmptyState icon={<ShieldCheck />} title="No profiles yet" action={<Button onClick={() => setEdit({ ...BLANK, name: 'Standard exam' })}><Plus aria-hidden /> Create “Standard exam”</Button>}>
          A common starting point: full screen requested, copy/paste blocked, a warning after 3 tab switches.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.map((p) => (
            <Card key={p.id} className="flex flex-col p-4">
              <h3 className="font-display text-lg font-medium">{p.name}</h3>
              <ul className="mt-2 flex-1 space-y-1 text-sm text-muted-foreground">
                <li>{p.require_fullscreen ? 'Asks for full screen' : 'Full screen optional'}</li>
                <li>{p.block_copy_paste ? 'Copy and paste blocked' : 'Copy and paste allowed'}</li>
                <li>{p.max_tab_switches ? `Warning after ${p.max_tab_switches} tab switches` : 'No tab-switch warning'}</li>
                <li>Heartbeat every {p.heartbeat_interval_sec} s</li>
              </ul>
              <div className="mt-4 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit(p)}>Edit</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => remove.mutate(p.id)}><Trash2 aria-hidden /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <ProfileDialog value={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function ProfileDialog({ value, onClose }: { value: Partial<Profile> | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [p, setP] = useState<Partial<Profile>>({});
  const v = { ...BLANK, ...value, ...p };
  const set = (patch: Partial<Profile>) => setP((cur) => ({ ...cur, ...patch }));
  const save = useMutation({
    mutationFn: async () => {
      const row = { name: v.name.trim(), require_fullscreen: v.require_fullscreen, block_copy_paste: v.block_copy_paste, block_context_menu: v.block_context_menu,
        max_tab_switches: v.max_tab_switches ?? 0, heartbeat_interval_sec: v.heartbeat_interval_sec, auto_submit_on_exit: false };
      if (value?.id) unwrap(await sb().from('proctoring_profiles').update(row).eq('id', value.id));
      else unwrap(await sb().from('proctoring_profiles').insert({ ...row, owner_id: await currentUserId() }));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['proctoring-profiles'] }); toast('Profile saved'); setP({}); onClose(); },
    onError: (e) => toastError(e),
  });
  const close = () => { setP({}); onClose(); };
  return (
    <Dialog open={!!value} onClose={close} title={value?.id ? 'Edit profile' : 'New profile'}
      footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button disabled={!v.name.trim() || save.isPending} onClick={() => save.mutate()}>Save profile</Button></>}>
      <div className="space-y-4">
        <Field label="Name" htmlFor="pp-name"><Input id="pp-name" value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Standard exam" /></Field>
        <Switch checked={v.require_fullscreen} onChange={(x) => set({ require_fullscreen: x })} label={<>Ask for full screen<span className="block text-muted-foreground">Exits are recorded and warned about; the exam keeps going.</span></>} />
        <Switch checked={v.block_copy_paste} onChange={(x) => set({ block_copy_paste: x })} label="Block copy and paste in the exam" />
        <Switch checked={v.block_context_menu} onChange={(x) => set({ block_context_menu: x })} label="Block the right-click menu" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Warn after this many tab switches" htmlFor="pp-tabs" hint="Empty for no warning.">
            <Input id="pp-tabs" type="number" min={1} max={50} className="font-mono" value={v.max_tab_switches || ''} onChange={(e) => set({ max_tab_switches: e.target.value === '' ? null : Math.max(1, Number(e.target.value)) })} />
          </Field>
          <Field label="Heartbeat (seconds)" htmlFor="pp-hb" hint="How often the exam checks in.">
            <Input id="pp-hb" type="number" min={5} max={120} className="font-mono" value={v.heartbeat_interval_sec} onChange={(e) => set({ heartbeat_interval_sec: Math.min(120, Math.max(5, Number(e.target.value))) })} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}
