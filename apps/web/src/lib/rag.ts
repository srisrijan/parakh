'use client';
import { useQuery } from '@tanstack/react-query';

/**
 * Client side of the RAG integration. The browser only talks to this app's
 * /api/rag/* routes (src/app/api/rag); those forward to the RAG service with
 * the teacher's session token. Event shapes mirror apps/rag/app/generation/service.py.
 */

export type GenQuestion = {
  id: string;
  type: string;
  stem: string;
  difficulty: 'easy' | 'medium' | 'hard';
  bloom: string | null;
  topic: string | null;
  options: { content: string; correct: boolean }[];
  accepted_answers: string[] | null;
  numeric_value: number | null;
  explanation: string | null;
  needs_review: boolean;
  grounding: { ok: boolean; similarity: number; quote_ratio: number; reasons: string[] };
  source: { chunk_id: string; material_id: string; material_title: string | null; pages: string | null; section: string | null; quote: string };
};

export type RagEvent =
  | { type: 'run'; run_id: string; planned: number; batches: number; provider: string; model: string }
  | { type: 'warning'; message: string; batch?: number; kind?: string }
  | { type: 'question'; question: GenQuestion }
  | { type: 'done'; run_id: string; status: 'succeeded' | 'partial' | 'failed'; planned: number; saved: number; flagged: number; dropped: number; seconds: number };

export type GenerateBody = {
  mode?: 'material' | 'topic' | 'syllabus';
  material_ids?: string[];
  topic?: string;
  topics?: string[];
  count?: number;
  types?: string[];
  difficulty?: Partial<Record<'easy' | 'medium' | 'hard', number>>;
  folder_id?: string | null;
  instructions?: string;
  replace_question_id?: string;
};

/** POST /api/rag/generate and call onEvent for each NDJSON line. Throws Error(detail) on a non-200. */
export async function streamGenerate(body: GenerateBody, onEvent: (e: RagEvent) => void, signal?: AbortSignal) {
  const res = await fetch('/api/rag/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let detail = `Generation failed (${res.status}).`;
    try { detail = (await res.json()).detail ?? detail; } catch { /* not JSON */ }
    throw new Error(detail);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as RagEvent);
    }
  }
  if (buf.trim()) onEvent(JSON.parse(buf) as RagEvent);
}

export type RagHealth =
  | { online: false; message: string }
  | {
      online: true;
      status: 'ok' | 'starting' | 'degraded';
      supabase: { missing: string[] };
      embedding: { model: string; ready: boolean; error: string | null };
      llm: { provider: string; model?: string; configured: boolean; message?: string };
      worker: { running: boolean; current_job?: string | null; processed?: number; last_error?: string | null; disabled?: boolean; missing_settings?: string[] };
    };

/** Polls the service status (cheap: the RAG /health route touches no database). */
export function useRagHealth(enabled = true) {
  return useQuery({
    queryKey: ['rag-health'],
    enabled,
    refetchInterval: (q) => (q.state.data && q.state.data.online && q.state.data.status === 'ok' ? 30_000 : 5_000),
    queryFn: async (): Promise<RagHealth> => {
      const r = await fetch('/api/rag/health', { cache: 'no-store' });
      if (!r.ok) return { online: false, message: 'Could not check the question generator.' };
      return r.json();
    },
  });
}

/** Ask the worker to look at the queue now. Best effort, never throws. */
export function wakeWorker() {
  fetch('/api/rag/wake', { method: 'POST' }).catch(() => undefined);
}

export const DIFFICULTY_PRESETS: Record<string, { label: string; mix: GenerateBody['difficulty'] }> = {
  balanced: { label: 'Balanced (30% easy · 50% medium · 20% hard)', mix: { easy: 0.3, medium: 0.5, hard: 0.2 } },
  easier: { label: 'Easier (50 · 40 · 10)', mix: { easy: 0.5, medium: 0.4, hard: 0.1 } },
  harder: { label: 'Harder (10 · 40 · 50)', mix: { easy: 0.1, medium: 0.4, hard: 0.5 } },
  easy: { label: 'Easy only', mix: { easy: 1 } },
  medium: { label: 'Medium only', mix: { medium: 1 } },
  hard: { label: 'Hard only', mix: { hard: 1 } },
};

export const GEN_TYPES = ['mcq_single', 'mcq_multi', 'true_false', 'fill_blank', 'short_answer', 'numeric'] as const;
export const DEFAULT_GEN_TYPES = ['mcq_single', 'mcq_multi', 'true_false', 'fill_blank', 'short_answer'];

/** "12" | "12–13" → "p. 12" / "pp. 12–13"; null for formats without pages (Word, text). */
export function pageLabel(pages: string | null | undefined, from?: number | null, to?: number | null) {
  const p = pages ?? (from ? (to && to !== from ? `${from}–${to}` : String(from)) : null);
  if (!p) return null;
  return p.includes('–') || p.includes('-') ? `pp. ${p}` : `p. ${p}`;
}
