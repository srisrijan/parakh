import 'server-only';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * Proxy to the RAG service (apps/rag, FastAPI on 127.0.0.1:5600 by default).
 *
 * The browser never talks to the RAG service directly: this route reads the
 * teacher's Supabase session from cookies and forwards the access token. The
 * RAG service verifies it against Supabase's JWKS and uses it for every
 * database call, so RLS applies exactly as in the web app.
 *
 * RAG_URL is a server-only env var. Locally it is http://127.0.0.1:5600; if the
 * web app is deployed and RAG runs on a laptop, point it at a tunnel URL
 * (docs/rag/TROUBLESHOOTING.md → "Deployed web app, RAG on my laptop").
 */
export const RAG_URL = (process.env.RAG_URL || 'http://127.0.0.1:5600').replace(/\/+$/, '');

export const RAG_DOWN =
  "The question generator isn't running. Start it with `pnpm dev:rag` (or `cd apps/rag && .venv/bin/python -m app`) and try again.";

export async function accessToken(): Promise<string | null> {
  const supabase = await supabaseServer();
  // getUser() validates the session with Supabase Auth; getSession() alone only reads the cookie.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

export function jsonError(status: number, detail: string) {
  return NextResponse.json({ detail }, { status, headers: { 'cache-control': 'no-store' } });
}

/** fetch() to the RAG service; a refused connection becomes a readable 503. */
export async function ragFetch(path: string, init: RequestInit & { token?: string | null } = {}): Promise<Response> {
  const { token, headers, ...rest } = init;
  try {
    return await fetch(`${RAG_URL}${path}`, {
      ...rest,
      cache: 'no-store',
      headers: {
        ...(rest.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    return jsonError(503, RAG_DOWN);
  }
}

/** Pass a JSON error from the RAG service through unchanged (it is already user-facing copy). */
export async function passError(res: Response) {
  let detail = `The question generator answered with an error (${res.status}).`;
  try {
    const body = await res.json();
    if (typeof body?.detail === 'string') detail = body.detail;
  } catch {
    /* not JSON */
  }
  return jsonError(res.status, detail);
}
