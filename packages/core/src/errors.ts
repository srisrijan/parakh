// Build plan §5.2 — the one place RPC exception strings become user-facing copy.

export type ErrorKind = 'auth' | 'forbidden' | 'not_found' | 'conflict' | 'invalid' | 'deadline' | 'network' | 'unknown';

export interface MappedError {
  code: string;
  kind: ErrorKind;
  message: string;
}

const MAP: Record<string, { kind: ErrorKind; message: string }> = {
  AUTH_REQUIRED: { kind: 'auth', message: 'Please sign in again.' },
  FORBIDDEN: { kind: 'forbidden', message: "You don't have access to this." },
  NOT_TEST_OWNER: { kind: 'forbidden', message: "Only the test's author can preview it." },
  TEST_NOT_FOUND: { kind: 'not_found', message: 'This test no longer exists.' },
  ATTEMPT_NOT_FOUND: { kind: 'not_found', message: "We couldn't find your attempt." },
  ATTEMPT_NOT_ACTIVE: { kind: 'conflict', message: 'This attempt has already been submitted.' },
  DEADLINE_PASSED: { kind: 'deadline', message: "Time's up — your answers up to the deadline were saved." },
  TEST_NOT_PUBLISHED: { kind: 'conflict', message: 'This test is not open to students yet.' },
  NOT_ELIGIBLE: { kind: 'forbidden', message: "This test hasn't been assigned to you. Ask your teacher to add your class." },
  TEST_NOT_OPEN_YET: { kind: 'conflict', message: "This test hasn't opened yet." },
  TEST_CLOSED: { kind: 'conflict', message: 'This test has closed.' },
  LATE_ENTRY_CUTOFF_PASSED: { kind: 'conflict', message: 'Entry to this test has closed. Speak to your teacher.' },
  INVALID_PASSWORD: { kind: 'invalid', message: "That password isn't right. Check it with your teacher." },
  MAX_ATTEMPTS_REACHED: { kind: 'conflict', message: "You've used all your attempts for this test." },
  QUESTION_NOT_IN_TEST: { kind: 'invalid', message: "That question isn't part of this paper." },
  INVALID_TEACHER_INVITE: { kind: 'invalid', message: "That invite code isn't valid or has expired." },
  ROLE_CHANGE_NOT_PERMITTED: { kind: 'forbidden', message: "You can't change your own role." },
  INVALID_JOIN_CODE: { kind: 'invalid', message: "That class code doesn't match an open class." },
  DIFFERENT_INSTITUTION: { kind: 'conflict', message: 'That class belongs to a different institution.' },
  QUESTION_NOT_FOUND: { kind: 'not_found', message: 'That question no longer exists.' },
  QUESTION_NOT_LATEST: { kind: 'conflict', message: 'A newer version of this question exists. Open that one instead.' },
  TEST_PUBLISHED_LOCKED: { kind: 'conflict', message: 'This test is published, so its paper is locked. Unpublish it to make changes.' },
  TEST_NOT_DRAFT: { kind: 'conflict', message: 'This test is already published.' },
  TEST_HAS_ATTEMPTS: { kind: 'conflict', message: 'Students have already sat this test, so it can no longer be unpublished.' },
  STALE_ORDER: { kind: 'conflict', message: 'The paper changed in another tab. We reloaded it — try again.' },
  SECTION_NOT_IN_TEST: { kind: 'invalid', message: 'That section belongs to a different test.' },
  PASSWORD_TOO_SHORT: { kind: 'invalid', message: 'Use a password of at least 4 characters.' },
  FOLDER_CYCLE: { kind: 'invalid', message: "A folder can't be moved inside itself." },
  MARKS_OUT_OF_RANGE: { kind: 'invalid', message: 'Marks must be between 0 and the question maximum.' },
  NOT_SUBMITTED: { kind: 'conflict', message: 'This attempt has not been submitted yet.' },
};

/** Pull the bare exception code out of a Postgres / PostgREST error. */
export function errorCode(err: unknown): string {
  const msg =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : '';
  const m = msg.match(/^([A-Z][A-Z_]{3,})(?::|\b)/);
  if (m?.[1]) return m[1];
  if (/folder.*(cycle|ancestor|own parent)/i.test(msg)) return 'FOLDER_CYCLE';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'NETWORK';
  return 'UNKNOWN';
}

export function mapError(err: unknown): MappedError {
  const code = errorCode(err);
  const hit = MAP[code];
  if (hit) return { code, ...hit };
  if (code === 'NETWORK') {
    return { code, kind: 'network', message: "You're offline or the server can't be reached. Try again in a moment." };
  }
  // INVALID_QUESTION: <human text> — the server already wrote the copy.
  const raw = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
  const detail = raw.match(/^INVALID_QUESTION:\s*(.+)$/);
  if (detail?.[1]) return { code: 'INVALID_QUESTION', kind: 'invalid', message: detail[1] };
  return { code, kind: 'unknown', message: raw || 'Something went wrong. Try again.' };
}

export function isDeadlinePassed(err: unknown): boolean {
  return errorCode(err) === 'DEADLINE_PASSED';
}
