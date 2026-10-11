'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { mapError } from '@parakh/core';
import { Button, Input, toast } from '@parakh/ui';
import { sb, unwrap } from '@/lib/db';

export function JoinClass({ compact }: { compact?: boolean }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const join = useMutation({
    mutationFn: async () => unwrap(await sb().rpc('join_section', { p_code: code.trim() })) as unknown as { course_name: string; section_name: string },
    onSuccess: (r) => { toast(`Joined ${r.course_name}`, { description: r.section_name }); setCode(''); setErr(null); qc.invalidateQueries(); },
    onError: (e) => setErr(mapError(e).message),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) join.mutate(); }} className="space-y-1.5">
      <label htmlFor="join-code" className={compact ? 'sr-only' : 'text-sm font-medium'}>Class code</label>
      <div className="flex gap-2">
        <Input id="join-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. OS-A26" className="font-mono uppercase" autoComplete="off" aria-invalid={!!err} />
        <Button type="submit" variant="outline" disabled={!code.trim() || join.isPending}>Join class</Button>
      </div>
      {err ? <p role="alert" className="text-sm font-medium">{err}</p> : null}
    </form>
  );
}
