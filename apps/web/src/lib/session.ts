import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { Profile } from '@parakh/core/types';
import { supabaseServer } from './supabase/server';

/** One helper for every guard: { user, profile } or nulls. Cached per request. */
export const getSessionProfile = cache(async () => {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { user: null, profile: null as Profile | null };
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  return { user, profile: profile as Profile | null };
});

export function homeFor(role: Profile['role'] | undefined | null) {
  return role === 'teacher' || role === 'admin' ? '/teacher' : '/student';
}

/** Server-side role guard (Phase 0 checklist: a student on /teacher is bounced server-side). */
export async function requireRole(roles: Profile['role'][], next?: string) {
  const { user, profile } = await getSessionProfile();
  if (!user || !profile) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  if (!roles.includes(profile.role)) redirect(homeFor(profile.role));
  return { user, profile };
}
