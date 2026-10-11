'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Field, Spinner } from '@parakh/ui';
import { AuthShell } from '@/components/auth/auth-shell';
import { authMessage } from '@/components/auth/auth-error';
import { PasswordInput } from '@/components/auth/password-input';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const pw = String(fd.get('password'));
    if (pw !== String(fd.get('confirm'))) return setError("The two passwords don't match.");
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) {
      setBusy(false);
      return setError(authMessage(error));
    }
    await sb.auth.signOut();
    router.replace('/login?reset=1');
  }

  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="New password" htmlFor="password" hint="At least 8 characters.">
          <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required minLength={8} />
        </Field>
        {error ? <p role="alert" className="text-sm font-medium">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? <Spinner /> : null} Update password</Button>
      </form>
    </AuthShell>
  );
}
