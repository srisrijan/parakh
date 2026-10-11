import type { Metadata } from 'next';
import { ImportView } from './import-view';

export const metadata: Metadata = { title: 'Import questions' };
export default function ImportPage() {
  return <ImportView />;
}
