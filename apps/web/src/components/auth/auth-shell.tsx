import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { buttonVariants, cn } from '@parakh/ui';
import { FloatingPaths } from '@/components/floating-paths';
import { ThemeToggle } from '@/components/theme-toggle';
import { Wordmark } from '@/components/wordmark';

/**
 * Split-screen auth layout. Structure adapted from the 21st.dev "Auth Page"
 * template (efferd): decorative paths aside + centred form. Re-drawn on the
 * Graphite tokens: ink paths instead of slate RGBA, Fraunces headings, CSS
 * motion that honours prefers-reduced-motion, and no social sign-in (OAuth
 * is deferred until after Phase 2).
 */
export function AuthShell({ title, description, children, footer }: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative min-h-dvh lg:grid lg:grid-cols-2">
      <aside className="relative isolate hidden min-h-dvh flex-col overflow-hidden border-r bg-muted/60 p-10 [contain:paint] lg:flex">
        <div className="absolute inset-0 text-foreground" aria-hidden>
          <FloatingPaths position={1} className="auth-drift" />
          <FloatingPaths position={-1} className="auth-drift auth-drift-reverse" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-background to-transparent" aria-hidden />
        <Wordmark className="relative z-10" />
        <div className="relative z-10 mt-auto max-w-lg">
          <p className="font-display text-4xl leading-[1.1] font-normal tracking-tight">
            Stop writing question papers at 11pm.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
            <li>Build a question bank once and assemble papers in minutes.</li>
            <li>Exams with a server-held timer, a question palette and answers saved as students go.</li>
            <li>Objective questions marked the moment a student submits.</li>
          </ul>
        </div>
      </aside>

      <div className="relative isolate flex min-h-dvh flex-col px-4 py-6 sm:px-6">
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div className="absolute -top-40 right-0 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(closest-side,var(--muted),transparent)]" />
        </div>
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2')}>
            <ChevronLeft aria-hidden /> Home
          </Link>
          <ThemeToggle />
        </div>
        <div className="relative z-10 mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <Wordmark className="mb-8 lg:hidden" />
          <h1 className="font-display text-3xl font-normal tracking-tight">{title}</h1>
          {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-8 text-sm text-muted-foreground">{footer}</div> : null}
        </div>
      </div>
    </main>
  );
}
