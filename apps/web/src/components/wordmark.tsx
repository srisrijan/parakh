import Link from 'next/link';
import { cn } from '@parakh/ui';

export function Wordmark({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn('inline-flex items-baseline gap-2 rounded-sm', className)} aria-label="Parakh home">
      <span className="font-display text-xl font-medium tracking-tight">Parakh</span>
      <span className="text-sm text-muted-foreground" lang="hi">परख</span>
    </Link>
  );
}
