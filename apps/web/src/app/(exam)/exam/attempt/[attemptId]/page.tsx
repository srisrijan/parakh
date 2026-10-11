import type { Metadata } from 'next';
import { AttemptLoader } from './attempt-loader';

export const metadata: Metadata = { title: 'Exam' };
export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <AttemptLoader attemptId={attemptId} />;
}
