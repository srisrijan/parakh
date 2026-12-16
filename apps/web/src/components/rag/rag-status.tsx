'use client';
import { CircleAlert, Loader } from 'lucide-react';
import { Notice } from '@parakh/ui';
import type { RagHealth } from '@/lib/rag';

/**
 * One calm line about the RAG service when something stands in the way.
 * `need` says what the current screen needs: 'ingest' (worker + model) or
 * 'generate' (also an LLM provider). Renders nothing when all is well.
 */
export function RagStatus({ health, need, className }: { health: RagHealth | undefined; need: 'ingest' | 'generate'; className?: string }) {
  if (!health) return null;
  const msg = describe(health, need);
  if (!msg) return null;
  return (
    <Notice className={className} icon={msg.busy ? <Loader className="animate-spin" aria-hidden /> : <CircleAlert aria-hidden />}>
      <p className="font-medium">{msg.title}</p>
      <p className="mt-0.5 text-muted-foreground">{msg.body}</p>
    </Notice>
  );
}

function describe(h: RagHealth, need: 'ingest' | 'generate'): { title: string; body: React.ReactNode; busy?: boolean } | null {
  if (!h.online) {
    return {
      title: "The question generator isn't running",
      body: (
        <>Uploads are saved and wait in the queue. Start it on this computer with <code className="font-mono text-xs">pnpm dev:rag</code> and processing picks up where it left off.</>
      ),
    };
  }
  if (h.supabase.missing.length) {
    return {
      title: 'The question generator is missing its database keys',
      body: <>Add {h.supabase.missing.map((k, i) => <span key={k}>{i ? ' and ' : ''}<code className="font-mono text-xs">{k}</code></span>)} to <code className="font-mono text-xs">apps/rag/.env</code>, then restart it.</>,
    };
  }
  if (h.embedding.error) {
    return { title: "The search model couldn't load", body: h.embedding.error };
  }
  if (!h.embedding.ready) {
    return { title: 'The search model is loading', body: 'The first start downloads it once (about 550 MB). Uploads are processed as soon as it is ready.', busy: true };
  }
  if (need === 'generate' && !h.llm.configured) {
    return {
      title: 'No AI model is set up for writing questions',
      body: <>Set <code className="font-mono text-xs">LLM_PROVIDER</code> in <code className="font-mono text-xs">apps/rag/.env</code> (see docs/rag/STEPS.md). Your material is still processed and searchable.</>,
    };
  }
  return null;
}
