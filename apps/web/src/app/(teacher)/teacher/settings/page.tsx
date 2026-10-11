import type { Metadata } from 'next';
import { PageHeader } from '@parakh/ui';
import { ProfileForm } from '@/components/account/profile-form';
import { InviteCard } from './invite-card';
import { getSessionProfile } from '@/lib/session';

export const metadata: Metadata = { title: 'Settings' };
export default async function SettingsPage() {
  const { profile } = await getSessionProfile();
  return (
    <>
      <PageHeader title="Settings" />
      <ProfileForm />
      {profile?.role === 'admin' ? <InviteCard /> : null}
    </>
  );
}
