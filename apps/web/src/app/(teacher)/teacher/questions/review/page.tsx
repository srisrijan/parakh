import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReviewView } from './review-view';

export const metadata: Metadata = { title: 'Review AI questions' };
export default function ReviewPage() {
  return <Suspense><ReviewView /></Suspense>;
}
