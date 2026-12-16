import { accessToken, jsonError, passError, ragFetch } from '@/lib/rag-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/rag/generate → RAG POST /generate.
 * Streams NDJSON events through untouched: run, warning, question, done.
 * If the teacher closes the tab, request.signal aborts the upstream request and
 * the RAG service stops spending tokens (questions already saved are kept).
 */
export async function POST(request: Request) {
  const token = await accessToken();
  if (!token) return jsonError(401, 'Sign in again to generate questions.');

  let upstream: Response;
  try {
    upstream = await ragFetch('/generate', { method: 'POST', body: await request.text(), token, signal: request.signal });
  } catch {
    return new Response(null, { status: 499 }); // client went away before the stream started
  }
  if (!upstream.ok || !upstream.body) return passError(upstream);

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
      'x-run-id': upstream.headers.get('x-run-id') ?? '',
    },
  });
}
