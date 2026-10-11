'use client';
import * as React from 'react';
import { cn } from './cn';

/**
 * Native <dialog>: focus trapping, Esc and inert background come from the
 * platform, so no library defaults (fonts, motion) leak in.
 */
export function Dialog({
  open, onClose, title, description, children, footer, className, side,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  /** 'right' and 'bottom' render as a sheet. */
  side?: 'center' | 'right' | 'bottom';
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const s = side ?? 'center';
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="dialog-title"
      className={cn(
        'border bg-card p-0 text-card-foreground shadow-xl',
        s === 'center' && 'm-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg',
        s === 'right' && 'ml-auto mr-0 h-dvh max-h-dvh w-[min(36rem,100vw)] rounded-none',
        s === 'bottom' && 'mb-0 mt-auto max-h-[85dvh] w-full max-w-full rounded-t-xl',
        className,
      )}
    >
      {open ? (
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
            <div className="min-w-0">
              <h2 id="dialog-title" className="font-display text-xl font-medium leading-tight">{title}</h2>
              {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
