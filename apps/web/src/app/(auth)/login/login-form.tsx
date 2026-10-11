'use client';
import { AtSign } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, Field, Input, Notice, Spinner } from '@parakh/ui';
import { authMessage } from '@/components/auth/auth-error';
import { PasswordInput } from '@/components/auth/password-input';
import { supabaseBrowser } from '@/lib/supabase/client';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({
      email: String(fd.get('email')).trim(),
      password: String(fd.get('password')),
    });
    if (error) {
      setError(authMessage(error));
      setBusy(false);
      return;
    }
    router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/go');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
      {params.get('reset') === '1' ? <Notice>Password updated. Sign in with your new password.</Notice> : null}
      {params.get('error') ? <Notice tone="strong">That link has expired or was already used. Try again.</Notice> : null}
      <Field label="Email" htmlFor="email">
        <div className="relative">
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@college.edu" className="pl-9" />
          <AtSign className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        </div>
      </Field>
      <Field label={<span className="flex w-full items-center justify-between">Password<Link href="/forgot-password" className="text-sm font-normal text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Forgot password?</Link></span>} htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" required minLength={6} />
      </Field>
      {error ? <p role="alert" className="text-sm font-medium">{error}</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : null} Sign in
      </Button>
    </form>
  );
}
