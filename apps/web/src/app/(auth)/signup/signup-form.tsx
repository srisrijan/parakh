'use client';
import { GraduationCap, MailCheck, Presentation } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, cn, Field, Input, Notice, Spinner } from '@parakh/ui';
import { authMessage } from '@/components/auth/auth-error';
import { PasswordInput } from '@/components/auth/password-input';
import { supabaseBrowser } from '@/lib/supabase/client';

type Role = 'student' | 'teacher';

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<Role>(params.get('role') === 'teacher' ? 'teacher' : 'student');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? '').trim();
    const email = v('email');
    const password = String(fd.get('password') ?? '');
    const next: Record<string, string> = {};
    if (!v('full_name')) next.full_name = 'Enter your name as it should appear on results.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    if (role === 'teacher' && !v('invite_code')) next.invite_code = 'Enter the invite code your institution gave you.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    const sb = supabaseBrowser();

    // Gotcha (build plan Phase 0): validate role metadata in the form, before the
    // auth user exists. The trigger re-checks the code; this check is for UX.
    if (role === 'teacher') {
      const { data: ok } = await sb.rpc('check_teacher_invite', { p_code: v('invite_code'), p_email: email });
      if (!ok) {
        setErrors({ invite_code: "That invite code isn't valid, has expired, or is locked to a different email." });
        setBusy(false);
        return;
      }
    }

    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          full_name: v('full_name'),
          role,
          invite_code: role === 'teacher' ? v('invite_code').toUpperCase() : undefined,
          roll_number: role === 'student' ? v('roll_number') || undefined : undefined,
          join_code: role === 'student' ? v('join_code').toUpperCase() || undefined : undefined,
        },
      },
    });
    setBusy(false);
    if (error) return setErrors({ form: authMessage(error) });
    if (!data.session) return setConfirmEmail(email);
    router.replace('/go');
    router.refresh();
  }

  if (confirmEmail) {
    return (
      <Notice icon={<MailCheck />}>
        <p className="font-medium">Check your inbox</p>
        <p className="mt-1 text-muted-foreground">We sent a confirmation link to {confirmEmail}. Open it on this device to finish signing up.</p>
      </Notice>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">I am a</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {([
            { value: 'student', label: 'Student', hint: 'Sit tests', Icon: GraduationCap },
            { value: 'teacher', label: 'Teacher', hint: 'Set tests', Icon: Presentation },
          ] as const).map(({ value, label, hint, Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={role === value}
              onClick={() => { setRole(value); setErrors({}); }}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3 text-left',
                role === value ? 'border-foreground bg-card ring-1 ring-foreground' : 'border-input hover:bg-accent',
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Full name" htmlFor="full_name" error={errors.full_name}>
        <Input id="full_name" name="full_name" autoComplete="name" required aria-invalid={!!errors.full_name} />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@college.edu" />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters.">
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} aria-invalid={!!errors.password} />
      </Field>

      {role === 'teacher' ? (
        <Field label="Invite code" htmlFor="invite_code" error={errors.invite_code} hint="Teachers join by invitation so only staff can publish tests to your institution.">
          <Input id="invite_code" name="invite_code" autoComplete="off" required className="font-mono uppercase" aria-invalid={!!errors.invite_code} />
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={<>Roll number <span className="font-normal text-muted-foreground">(optional)</span></>} htmlFor="roll_number">
            <Input id="roll_number" name="roll_number" autoComplete="off" className="font-mono" />
          </Field>
          <Field label={<>Class code <span className="font-normal text-muted-foreground">(optional)</span></>} htmlFor="join_code">
            <Input id="join_code" name="join_code" autoComplete="off" defaultValue={params.get('code') ?? ''} className="font-mono uppercase" />
          </Field>
        </div>
      )}

      {errors.form ? <p role="alert" className="text-sm font-medium">{errors.form}</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Spinner /> : null} Create {role} account
      </Button>
    </form>
  );
}
