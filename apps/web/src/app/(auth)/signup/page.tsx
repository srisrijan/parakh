import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { SignupForm } from './signup-form';

export const metadata: Metadata = { title: 'Create an account' };

export default function SignupPage() {
  return (
    <AuthShell
      title="Create your account"
      description="Students can sign up straight away. Teachers need an invite code from their institution."
      footer={<>Already have an account? <Link href="/login" className="font-medium text-foreground underline underline-offset-4">Sign in</Link></>}
    >
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
