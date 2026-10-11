import { Toaster } from '@parakh/ui';
import { StudentHeader } from '@/components/shell/student-header';
import { requireRole } from '@/lib/session';

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['student'], '/student');
  return (
    <div className="min-h-dvh">
      <StudentHeader name={profile.full_name ?? profile.display_name ?? 'Student'} />
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <Toaster />
    </div>
  );
}
