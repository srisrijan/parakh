'use client';
import { mapError } from '@parakh/core';
import { toast } from '@parakh/ui';
import { supabaseBrowser } from './supabase/client';

export const sb = () => supabaseBrowser();

/** Throw PostgREST errors so TanStack Query sees them. */
export function unwrap<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export function toastError(err: unknown, title = "That didn't work") {
  toast(title, { description: mapError(err).message });
}

/**
 * 0014 grants column privileges on tests (password_hash is never readable),
 * so select=* fails. Always select this list.
 */
export const TEST_COLUMNS =
  'id, owner_id, institution_id, course_id, folder_id, title, description, instructions, status, delivery_mode, duration_seconds, opens_at, closes_at, late_entry_cutoff_sec, submit_grace_sec, allow_free_navigation, show_palette, allow_mark_for_review, shuffle_questions, shuffle_options, questions_per_page, max_attempts, total_marks, passing_marks, negative_marking, require_password, access_scope, results_visibility, show_correct_answers, show_explanations, proctoring_profile_id, created_at, updated_at, published_at';

export async function currentUserId(): Promise<string> {
  const { data } = await sb().auth.getUser();
  if (!data.user) throw new Error('AUTH_REQUIRED');
  return data.user.id;
}
