'use client';
import { BookOpen, ClipboardList, FolderTree, LayoutDashboard, ListChecks, Menu, Radio, Settings, ShieldCheck, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { Wordmark } from '@/components/wordmark';
import { SignOutButton } from './sign-out-button';

const NAV = [
  { href: '/teacher', label: 'Overview', Icon: LayoutDashboard, exact: true },
  { href: '/teacher/library', label: 'Library', Icon: FolderTree },
  { href: '/teacher/questions', label: 'Question bank', Icon: BookOpen },
  { href: '/teacher/questions/review', label: 'Review queue', Icon: ListChecks },
  { href: '/teacher/tests', label: 'Tests', Icon: ClipboardList },
  { href: '/teacher/live', label: 'Live', Icon: Radio },
  { href: '/teacher/classes', label: 'Classes', Icon: Users },
  { href: '/teacher/proctoring', label: 'Proctoring', Icon: ShieldCheck },
  { href: '/teacher/settings', label: 'Settings', Icon: Settings },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  // The most specific match wins, so /teacher/questions/review lights "Review queue", not "Question bank".
  const current = NAV.filter(({ href, exact }) => (exact ? path === href : path === href || path.startsWith(href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Teacher" className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, Icon }) => {
        const active = href === current;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-10 items-center gap-3 rounded-md px-3 text-sm',
              active ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Account({ name, email }: { name: string; email: string }) {
  return (
    <div className="border-t pt-3">
      <div className="px-3 pb-2">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{email}</p>
      </div>
      <div className="flex items-center justify-between gap-2 px-1">
        <SignOutButton />
        <ThemeToggle />
      </div>
    </div>
  );
}

export function TeacherSidebar({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r bg-card px-3 py-5 lg:flex">
        <Wordmark href="/teacher" className="px-3" />
        <div className="flex-1 overflow-y-auto"><NavLinks /></div>
        <Account name={name} email={email} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <Wordmark href="/teacher" />
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="grid size-11 cursor-pointer place-items-center rounded-md hover:bg-accent">
          <Menu className="size-5" aria-hidden />
        </button>
      </header>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-foreground/30" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-6 border-r bg-card px-3 py-4">
            <div className="flex items-center justify-between px-3">
              <Wordmark href="/teacher" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid size-11 cursor-pointer place-items-center rounded-md hover:bg-accent">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto"><NavLinks onNavigate={() => setOpen(false)} /></div>
            <Account name={name} email={email} />
          </div>
        </div>
      ) : null}
    </>
  );
}
