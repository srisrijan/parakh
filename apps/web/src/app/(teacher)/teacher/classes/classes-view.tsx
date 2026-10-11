'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import {
  Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Placeholder, Switch, Table, TBody, Td, Th, THead, toast, Tr,
} from '@parakh/ui';
import { currentUserId, sb, toastError, unwrap } from '@/lib/db';

type Section = { id: string; name: string; term: string | null; join_code: string | null; is_open: boolean; enrollments: { count: number }[] };
type Course = { id: string; code: string | null; name: string; description: string | null; class_sections: Section[] };

function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => a[b % a.length]).join('');
}

export function ClassesView() {
  const qc = useQueryClient();
  const [courseOpen, setCourseOpen] = useState(false);
  const [sectionFor, setSectionFor] = useState<Course | null>(null);
  const [roster, setRoster] = useState<Section | null>(null);

  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: async () =>
      unwrap(await sb().from('courses').select('id, code, name, description, class_sections(id, name, term, join_code, is_open, enrollments(count))').eq('is_archived', false).order('created_at')) as unknown as Course[],
  });

  const toggleOpen = useMutation({
    mutationFn: async (s: Section) => unwrap(await sb().from('class_sections').update({ is_open: !s.is_open }).eq('id', s.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['courses'] }),
    onError: (e) => toastError(e),
  });

  return (
    <>
      <PageHeader
        title="Classes"
        description="Courses and the sections students join. Assign a test to a section and everyone enrolled can sit it."
        actions={<Button onClick={() => setCourseOpen(true)}><Plus aria-hidden /> New course</Button>}
      />

      {courses.isPending ? (
        <div className="space-y-4"><Placeholder className="h-40" /><Placeholder className="h-40" /></div>
      ) : courses.isError ? (
        <EmptyState title="Couldn't load your courses">Check your connection and reload the page.</EmptyState>
      ) : !courses.data.length ? (
        <EmptyState icon={<Users />} title="Create your first course" action={<Button onClick={() => setCourseOpen(true)}><Plus aria-hidden /> New course</Button>}>
          A course holds one or more sections. Each section gets a join code you share with students.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {courses.data.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
                <div>
                  <h2 className="font-display text-xl font-medium">
                    {c.code ? <span className="mr-2 font-mono text-base text-muted-foreground">{c.code}</span> : null}
                    {c.name}
                  </h2>
                  {c.description ? <p className="mt-1 text-sm text-muted-foreground">{c.description}</p> : null}
                </div>
                <Button variant="outline" size="sm" onClick={() => setSectionFor(c)}><Plus aria-hidden /> Add section</Button>
              </div>
              {c.class_sections.length ? (
                <Table>
                  <THead><Tr><Th>Section</Th><Th>Join code</Th><Th className="text-right">Students</Th><Th>Accepting joins</Th><Th /></Tr></THead>
                  <TBody>
                    {c.class_sections.map((s) => (
                      <Tr key={s.id}>
                        <Td><span className="font-medium">{s.name}</span>{s.term ? <span className="ml-2 text-muted-foreground">{s.term}</span> : null}</Td>
                        <Td>
                          {s.join_code ? (
                            <button
                              type="button"
                              className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1 font-mono text-sm hover:bg-accent"
                              onClick={() => { void navigator.clipboard.writeText(s.join_code!); toast('Join code copied', { description: s.join_code! }); }}
                              aria-label={`Copy join code ${s.join_code}`}
                            >
                              {s.join_code} <Copy className="size-3.5 text-muted-foreground" aria-hidden />
                            </button>
                          ) : '—'}
                        </Td>
                        <Td className="text-right tabular-nums">{s.enrollments[0]?.count ?? 0}</Td>
                        <Td><Switch checked={s.is_open} onChange={() => toggleOpen.mutate(s)} label={<span className="sr-only">Accepting joins</span>} /></Td>
                        <Td className="text-right"><Button variant="ghost" size="sm" onClick={() => setRoster(s)}>Roster</Button></Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              ) : (
                <p className="p-5 text-sm text-muted-foreground">No sections yet. Add one to get a join code for students.</p>
              )}
            </Card>
          ))}
        </div>
      )}

      <CourseDialog open={courseOpen} onClose={() => setCourseOpen(false)} />
      <SectionDialog course={sectionFor} onClose={() => setSectionFor(null)} />
      <RosterDialog section={roster} onClose={() => setRoster(null)} />
    </>
  );
}

function CourseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: async (v: { code: string; name: string; description: string }) => {
      const uid = await currentUserId();
      const { data: me } = await sb().from('profiles').select('institution_id').eq('id', uid).single();
      return unwrap(await sb().from('courses').insert({
        owner_id: uid, institution_id: me?.institution_id ?? null,
        code: v.code || null, name: v.name, description: v.description || null,
      }));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['courses'] }); toast('Course created'); onClose(); },
    onError: (e) => toastError(e),
  });
  return (
    <Dialog open={open} onClose={onClose} title="New course"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="course-form" disabled={create.isPending}>Create course</Button></>}>
      <form id="course-form" className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        create.mutate({ code: String(fd.get('code')).trim(), name: String(fd.get('name')).trim(), description: String(fd.get('description')).trim() });
      }}>
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <Field label="Code" htmlFor="code"><Input id="code" name="code" placeholder="CS-301" className="font-mono" /></Field>
          <Field label="Name" htmlFor="name"><Input id="name" name="name" required placeholder="Operating Systems" /></Field>
        </div>
        <Field label="Description" htmlFor="description"><Input id="description" name="description" /></Field>
      </form>
    </Dialog>
  );
}

function SectionDialog({ course, onClose }: { course: Course | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(randomCode);
  const create = useMutation({
    mutationFn: async (v: { name: string; term: string; join_code: string }) =>
      unwrap(await sb().from('class_sections').insert({ course_id: course!.id, name: v.name, term: v.term || null, join_code: v.join_code.toUpperCase() })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['courses'] }); toast('Section added'); setCode(randomCode()); onClose(); },
    onError: (e: { code?: string }) => toastError(e.code === '23505' ? { message: 'That join code is taken. Pick another.' } : e),
  });
  return (
    <Dialog open={!!course} onClose={onClose} title="Add section" description={course?.name}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="section-form" disabled={create.isPending}>Add section</Button></>}>
      <form id="section-form" className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        create.mutate({ name: String(fd.get('name')).trim(), term: String(fd.get('term')).trim(), join_code: code.trim() });
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="sname"><Input id="sname" name="name" required placeholder="Section A" /></Field>
          <Field label="Term" htmlFor="term"><Input id="term" name="term" placeholder="2026 Odd" /></Field>
        </div>
        <Field label="Join code" htmlFor="join" hint="Students type this at signup or from their dashboard.">
          <div className="flex gap-2">
            <Input id="join" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="font-mono uppercase" required minLength={4} maxLength={16} />
            <Button variant="outline" onClick={() => setCode(randomCode())}>New code</Button>
          </div>
        </Field>
      </form>
    </Dialog>
  );
}

function RosterDialog({ section, onClose }: { section: Section | null; onClose: () => void }) {
  const roster = useQuery({
    queryKey: ['roster', section?.id],
    enabled: !!section,
    queryFn: async () =>
      unwrap(await sb().from('enrollments').select('id, status, enrolled_at, profiles(full_name, roll_number)').eq('section_id', section!.id).order('enrolled_at')) as unknown as
        { id: string; status: string; enrolled_at: string; profiles: { full_name: string | null; roll_number: string | null } | null }[],
  });
  return (
    <Dialog open={!!section} onClose={onClose} side="right" title={section ? `${section.name} roster` : ''} description={section?.join_code ? `Join code ${section.join_code}` : undefined}>
      {roster.isPending ? <Placeholder className="h-64" /> : !roster.data?.length ? (
        <p className="text-sm text-muted-foreground">Nobody has joined yet. Share the join code with your students.</p>
      ) : (
        <Table>
          <THead><Tr><Th>Roll no.</Th><Th>Name</Th><Th>Status</Th></Tr></THead>
          <TBody>
            {roster.data.map((r) => (
              <Tr key={r.id}>
                <Td className="font-mono text-xs">{r.profiles?.roll_number ?? '—'}</Td>
                <Td>{r.profiles?.full_name ?? 'Student'}</Td>
                <Td><Badge variant={r.status === 'active' ? 'outline' : 'muted'}>{r.status}</Badge></Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </Dialog>
  );
}
