'use client';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button, cn } from '@parakh/ui';
import { supabaseBrowser } from '@/lib/supabase/client';

export function SignOutButton({ className, compact }: { className?: string; compact?: boolean }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size={compact ? 'icon-sm' : 'sm'}
      className={cn(!compact && 'justify-start', className)}
      aria-label="Sign out"
      onClick={async () => {
        await supabaseBrowser().auth.signOut();
        router.replace('/login');
        router.refresh();
      }}
    >
      <LogOut aria-hidden />
      {compact ? null : 'Sign out'}
    </Button>
  );
}
