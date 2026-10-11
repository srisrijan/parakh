import type { Metadata } from 'next';
import { Preflight } from './preflight';

export const metadata: Metadata = { title: 'Before you start' };
export default async function Page({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = await params;
  return <Preflight testId={testId} />;
}
