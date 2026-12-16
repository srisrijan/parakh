import { Hero } from '@/components/marketing/hero';
import { getSessionProfile, homeFor } from '@/lib/session';

// Placeholder until the Phase 5 landing. Every line here is true of what ships today.
const FEATURES = [
  { id: 'bank', title: 'Question bank', body: 'Nine question types, filters by topic and difficulty, bulk import from Aiken, GIFT and CSV.' },
  { id: 'exams', title: 'Exams that behave', body: 'Frozen question order, a Moodle-style palette, mark for review, and an offline answer queue.' },
  { id: 'results', title: 'Results that teach', body: 'Per-question facility and discrimination, so a badly written question shows itself.' },
];

export default async function Home() {
  const { profile } = await getSessionProfile();
  return (
    <div className="flex min-h-dvh flex-col">
      <Hero account={profile ? { href: homeFor(profile.role) } : null} />
      <main className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-10">
        <dl className="grid gap-10 sm:grid-cols-3 sm:gap-8">
          {FEATURES.map((f) => (
            <div key={f.id} id={f.id} className="scroll-mt-8 border-t pt-6">
              <dt className="font-display text-2xl font-normal tracking-tight">{f.title}</dt>
              <dd className="mt-2 text-[15px] text-muted-foreground">{f.body}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}
