import { Toaster } from '@parakh/ui';
import { TeacherSidebar } from '@/components/shell/teacher-sidebar';
import { requireRole } from '@/lib/session';

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireRole(['teacher', 'admin'], '/teacher');
  return (
    <div className="lg:flex">
      <TeacherSidebar name={profile.full_name ?? profile.display_name ?? 'Teacher'} email={user.email ?? ''} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
      <Toaster />
    </div>
  );
}
