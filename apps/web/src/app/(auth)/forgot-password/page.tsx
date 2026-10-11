'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button, Field, Input, Notice, Spinner } from '@parakh/ui';
import { AuthShell } from '@/components/auth/auth-shell';
import { authMessage } from '@/components/auth/auth-error';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email')).trim();
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    if (error) setError(authMessage(error));
    else setSent(email);
  }

  return (
    <AuthShell
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      footer={<Link href="/login" className="font-medium text-foreground underline underline-offset-4">Back to sign in</Link>}
    >
      {sent ? (
        <Notice>If an account exists for <strong className="font-medium">{sent}</strong>, a reset link is on its way. It works once and expires in an hour.</Notice>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@college.edu" />
          </Field>
          {error ? <p role="alert" className="text-sm font-medium">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? <Spinner /> : null} Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
