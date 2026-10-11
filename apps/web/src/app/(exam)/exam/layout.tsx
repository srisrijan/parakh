import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/session';

/**
 * The exam surface is a separate product (§5.3): no nav, no sidebar, no
 * toasts, zero motion. globals.css kills all animation under data-surface.
 */
export default async function ExamLayout({ children }: { children: React.ReactNode }) {
  const { user } = await getSessionProfile();
  if (!user) redirect('/login');
  return <div data-surface="exam" className="min-h-dvh bg-background">{children}</div>;
}
