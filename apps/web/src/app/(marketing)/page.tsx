import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { buttonVariants, cn } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { Wordmark } from '@/components/wordmark';
import { getSessionProfile, homeFor } from '@/lib/session';

// Placeholder until the Phase 5 landing. Every line here is true of what ships today.
export default async function Home() {
  const { profile } = await getSessionProfile();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Wordmark />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {profile ? (
            <Link href={homeFor(profile.role)} className={buttonVariants({ size: 'sm' })}>Open Parakh</Link>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Sign in</Link>
              <Link href="/signup" className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>Create account</Link>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <p className="text-sm text-muted-foreground"><span lang="hi">परख</span> — to assess, to appraise</p>
        <h1 className="font-display mt-4 max-w-4xl text-5xl leading-[1.02] font-normal tracking-tight sm:text-7xl">
          Stop writing question papers at 11pm.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Keep your questions in one bank, assemble a paper in minutes, and run it as a real exam — a timer the server
          holds, answers saved as students go, and objective questions marked on submit.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup?role=teacher" className={buttonVariants({ size: 'xl' })}>I teach <ArrowRight aria-hidden /></Link>
          <Link href="/signup" className={buttonVariants({ size: 'xl', variant: 'outline' })}>I&rsquo;m a student</Link>
        </div>
        <dl className="mt-20 grid max-w-4xl gap-8 border-t pt-8 sm:grid-cols-3">
          {[
            ['Question bank', 'Nine question types, filters by topic and difficulty, bulk import from Aiken, GIFT and CSV.'],
            ['Exams that behave', 'Frozen question order, a Moodle-style palette, mark for review, and an offline answer queue.'],
            ['Results that teach', 'Per-question facility and discrimination, so a badly written question shows itself.'],
          ].map(([t, d]) => (
            <div key={t}>
              <dt className="font-display text-lg font-medium">{t}</dt>
              <dd className="mt-1.5 text-sm text-muted-foreground">{d}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}
