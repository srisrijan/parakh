import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BankView } from './bank-view';

export const metadata: Metadata = { title: 'Question bank' };
export default function QuestionsPage() {
  return <Suspense><BankView /></Suspense>;
}
