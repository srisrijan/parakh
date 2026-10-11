import type { Metadata } from 'next';
import { ProctoringView } from './proctoring-view';

export const metadata: Metadata = { title: 'Proctoring' };
export default function Page() {
  return <ProctoringView />;
}
