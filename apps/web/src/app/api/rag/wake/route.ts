import { NextResponse } from 'next/server';
import { accessToken, jsonError, ragFetch } from '@/lib/rag-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/rag/wake → RAG POST /ingest/wake. Called after an upload or a retry
 * so the worker claims the job now instead of at its next poll (≤ 3 s anyway).
 * Best effort: if RAG is down the job simply waits in the queue.
 */
export async function POST() {
  const token = await accessToken();
  if (!token) return jsonError(401, 'Sign in again.');
  const res = await ragFetch('/ingest/wake', { method: 'POST', token, signal: AbortSignal.timeout(3000) }).catch(() => null);
  return NextResponse.json({ woken: !!res?.ok });
}
