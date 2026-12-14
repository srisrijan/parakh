'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input, Placeholder, toast } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { currentUserId, sb, toastError, unwrap } from '@/lib/db';

export function ProfileForm({ showRoll }: { showRoll?: boolean }) {
  const router = useRouter();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const uid = await currentUserId();
      return unwrap(await sb().from('profiles').select('id, full_name, display_name, roll_number, department, role, institutions(name)').eq('id', uid).single());
    },
  });
  const save = useMutation({
    mutationFn: async (v: { full_name: string; display_name: string; roll_number: string; department: string }) =>
      unwrap(await sb().from('profiles').update({ full_name: v.full_name || null, display_name: v.display_name || null, roll_number: v.roll_number || null, department: v.department || null }).eq('id', me.data!.id)),
    onSuccess: () => { toast('Profile saved'); router.refresh(); },
    onError: (e: { code?: string }) => toastError(e.code === '23505' ? { message: 'That roll number is already used at your institution.' } : e),
  });
  if (me.isPending) return <Placeholder className="h-64" />;
  const p = me.data!;
  const inst = (p.institutions as { name: string } | null)?.name;
  return (
    <div className="grid max-w-3xl gap-6">
      <Card className="p-5">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const g = (k: string) => String(fd.get(k) ?? '').trim();
          save.mutate({ full_name: g('full_name'), display_name: g('display_name'), roll_number: g('roll_number'), department: g('department') });
        }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="pf-name"><Input id="pf-name" name="full_name" defaultValue={p.full_name ?? ''} required /></Field>
            <Field label="Display name" htmlFor="pf-disp" hint="Used on live-quiz leaderboards."><Input id="pf-disp" name="display_name" defaultValue={p.display_name ?? ''} /></Field>
            {showRoll ? <Field label="Roll number" htmlFor="pf-roll"><Input id="pf-roll" name="roll_number" defaultValue={p.roll_number ?? ''} className="font-mono" /></Field> : null}
            <Field label="Department" htmlFor="pf-dept"><Input id="pf-dept" name="department" defaultValue={p.department ?? ''} /></Field>
          </div>
          <p className="text-sm text-muted-foreground">Role: <span className="text-foreground capitalize">{p.role}</span>{inst ? <> · Institution: <span className="text-foreground">{inst}</span></> : null}</p>
          <Button type="submit" disabled={save.isPending}>Save profile</Button>
        </form>
      </Card>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div><p className="text-sm font-medium">Appearance</p><p className="text-sm text-muted-foreground">Day, night, or follow your device.</p></div>
        <ThemeToggle />
      </Card>
    </div>
  );
}
