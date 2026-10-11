'use client';
import * as React from 'react';
import { cn } from './cn';

export function Tabs<T extends string>({
  value, onChange, items, className,
}: { value: T; onChange: (v: T) => void; items: { value: T; label: React.ReactNode; count?: number }[]; className?: string }) {
  return (
    <div role="tablist" className={cn('flex gap-1 overflow-x-auto border-b', className)}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={cn(
              '-mb-px inline-flex h-10 cursor-pointer items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap',
              active ? 'border-foreground font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {it.label}
            {it.count !== undefined ? <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{it.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
