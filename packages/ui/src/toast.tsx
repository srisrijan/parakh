'use client';
import * as React from 'react';
import { cn } from './cn';

type ToastItem = { id: number; title: string; description?: string; tone?: 'default' | 'destructive' };
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(title: string, opts: { description?: string; tone?: 'default' | 'destructive'; durationMs?: number } = {}) {
  const id = nextId++;
  items = [...items, { id, title, description: opts.description, tone: opts.tone }].slice(-4);
  emit();
  setTimeout(() => dismiss(id), opts.durationMs ?? 4000);
}
function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** Mount once in the teacher and student shells. Never on the exam surface. */
export function Toaster() {
  const list = React.useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => items,
    () => items,
  );
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:right-4 sm:left-auto sm:items-end">
      {list.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto w-full max-w-sm rounded-md border px-4 py-3 shadow-lg',
            t.tone === 'destructive' ? 'border-destructive bg-card' : 'bg-card',
          )}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-sm text-muted-foreground">{t.description}</p> : null}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="cursor-pointer text-muted-foreground hover:text-foreground">
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
