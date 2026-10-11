import { mapError } from '@parakh/core';

/** Supabase Auth returns prose, not codes. Translate the ones people actually hit. */
export function authMessage(err: { message?: string; code?: string } | null | undefined): string {
  const m = err?.message ?? '';
  if (/invalid login credentials/i.test(m)) return "That email and password don't match an account.";
  if (/email not confirmed/i.test(m)) return 'Confirm your email first — we sent you a link when you signed up.';
  if (/already registered|already been registered|user_already_exists/i.test(m + (err?.code ?? ''))) return 'An account with this email already exists. Sign in instead.';
  if (/password should be at least|weak_password/i.test(m + (err?.code ?? ''))) return 'Use a password of at least 8 characters.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a minute and try again.';
  if (/INVALID_TEACHER_INVITE|Database error saving new user/i.test(m)) return "That invite code isn't valid or has expired.";
  return mapError(err).message;
}
