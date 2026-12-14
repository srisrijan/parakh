'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, EmptyState, PageHeader, Placeholder } from '@parakh/ui';
import { sb, unwrap } from '@/lib/db';
import { JoinClass } from '../join-class';

export default function StudentClasses() {
  const classes = useQuery({
    queryKey: ['my-classes'],
    queryFn: async () => unwrap(await sb().from('enrollments').select('id, status, class_sections(name, term, courses(code, name))').eq('status', 'active')) as unknown as
      { id: string; class_sections: { name: string; term: string | null; courses: { code: string | null; name: string } | null } | null }[],
  });
  return (
    <>
      <PageHeader title="Classes" description="Join a class with the code your teacher gives you." />
      <Card className="mb-8 max-w-md p-4"><JoinClass /></Card>
      {classes.isPending ? <Placeholder className="h-24" /> : !classes.data?.length ? (
        <EmptyState title="You haven't joined a class yet">Enter a class code above to see the tests set for that class.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {classes.data.map((c) => (
            <li key={c.id} className="px-4 py-3">
              <p className="font-medium">{c.class_sections?.courses?.code ? `${c.class_sections.courses.code} · ` : ''}{c.class_sections?.courses?.name}</p>
              <p className="text-sm text-muted-foreground">{c.class_sections?.name}{c.class_sections?.term ? ` · ${c.class_sections.term}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
