'use client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Card, Field, Input } from '@parakh/ui';
import { sb, toastError, unwrap } from '@/lib/db';

/** Admins mint teacher invite codes (D-02: teachers join by invitation). */
export function InviteCard() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const mint = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('create_teacher_invite', { p_email: email || undefined, p_max_uses: 1, p_expires_days: 14 })) as string,
    onSuccess: setCode,
    onError: (e) => toastError(e),
  });
  return (
    <Card className="mt-6 max-w-3xl space-y-3 p-5">
      <h2 className="font-display text-lg font-medium">Invite a teacher</h2>
      <p className="text-sm text-muted-foreground">One-use code, valid for 14 days. Lock it to an email address if you like.</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Email (optional)" htmlFor="inv-email" className="min-w-64 flex-1"><Input id="inv-email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" /></Field>
        <Button onClick={() => mint.mutate()} disabled={mint.isPending}>Create invite code</Button>
      </div>
      {code ? <p className="text-sm">Code: <code className="rounded bg-muted px-2 py-1 font-mono text-base">{code}</code></p> : null}
    </Card>
  );
}
