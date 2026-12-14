import { Badge } from '@parakh/ui';

export type Phase = 'draft' | 'upcoming' | 'open' | 'closed' | 'archived';

export function testPhase(t: { status: string; opens_at: string | null; closes_at: string | null }, now = Date.now()): Phase {
  if (t.status === 'draft') return 'draft';
  if (t.status === 'archived') return 'archived';
  if (t.opens_at && now < Date.parse(t.opens_at)) return 'upcoming';
  if (t.closes_at && now > Date.parse(t.closes_at)) return 'closed';
  return 'open';
}

const LABEL: Record<Phase, string> = { draft: 'Draft', upcoming: 'Scheduled', open: 'Open', closed: 'Closed', archived: 'Archived' };

export function StatusBadge({ phase }: { status?: string; phase: Phase }) {
  return <Badge variant={phase === 'open' ? 'default' : phase === 'draft' ? 'muted' : 'outline'}>{LABEL[phase]}</Badge>;
}
