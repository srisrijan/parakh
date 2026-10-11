import type { Metadata } from 'next';
import { Radio } from 'lucide-react';
import { EmptyState, PageHeader } from '@parakh/ui';

export const metadata: Metadata = { title: 'Live' };
export default function LivePage() {
  return (
    <>
      <PageHeader title="Live quiz" />
      <EmptyState icon={<Radio />} title="Live classroom quizzes arrive in Phase 4">
        Room codes, a projected question with a live answer chart, and a leaderboard. The exam delivery your students use today is under Tests.
      </EmptyState>
    </>
  );
}
