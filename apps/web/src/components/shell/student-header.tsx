'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@parakh/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { Wordmark } from '@/components/wordmark';
import { SignOutButton } from './sign-out-button';

const NAV = [
  { href: '/student', label: 'My tests', exact: true },
  { href: '/student/classes', label: 'Classes' },
];

export function StudentHeader({ name }: { name: string }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4 sm:px-6">
        <Wordmark href="/student" />
        <nav aria-label="Student" className="ml-2 hidden gap-1 sm:flex">
          {NAV.map((n) => {
            const active = n.exact ? path === n.href : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
                className={cn('rounded-md px-3 py-1.5 text-sm', active ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground')}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden max-w-40 truncate text-sm text-muted-foreground md:inline">{name}</span>
          <ThemeToggle />
          <SignOutButton compact />
        </div>
      </div>
      <nav aria-label="Student" className="mx-auto flex max-w-5xl gap-1 px-4 pb-2 sm:hidden">
        {NAV.map((n) => {
          const active = n.exact ? path === n.href : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
              className={cn('flex-1 rounded-md px-3 py-2 text-center text-sm', active ? 'bg-accent font-medium' : 'text-muted-foreground')}>
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
