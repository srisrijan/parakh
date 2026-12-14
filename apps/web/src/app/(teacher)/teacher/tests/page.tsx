import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TestsView } from './tests-view';

export const metadata: Metadata = { title: 'Tests' };
export default function TestsPage() {
  return <Suspense><TestsView /></Suspense>;
}
