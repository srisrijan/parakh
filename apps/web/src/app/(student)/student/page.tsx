import type { Metadata } from 'next';
import { DashboardView } from './dashboard-view';

export const metadata: Metadata = { title: 'My tests' };
export default function StudentHome() {
  return <DashboardView />;
}
