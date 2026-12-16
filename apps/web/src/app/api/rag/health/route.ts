import { NextResponse } from 'next/server';
import { accessToken, jsonError, RAG_DOWN, ragFetch } from '@/lib/rag-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/rag/health → RAG GET /health, plus `online`. Never throws: the UI shows the state. */
export async function GET() {
  if (!(await accessToken())) return jsonError(401, 'Sign in again.');
  const res = await ragFetch('/health', { signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!res || !res.ok) return NextResponse.json({ online: false, message: RAG_DOWN }, { headers: { 'cache-control': 'no-store' } });
  return NextResponse.json({ online: true, ...(await res.json()) }, { headers: { 'cache-control': 'no-store' } });
}
