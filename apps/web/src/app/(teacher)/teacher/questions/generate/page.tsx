import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GenerateView } from './generate-view';

export const metadata: Metadata = { title: 'Generate questions' };
export default function GeneratePage() {
  return <Suspense><GenerateView /></Suspense>;
}
