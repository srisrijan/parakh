import { NextResponse, type NextRequest } from 'next/server';
import { getSessionProfile, homeFor } from '@/lib/session';
import { publicUrl } from '@/lib/public-url';

/** Post-sign-in hop: send each role to its home. */
export async function GET(request: NextRequest) {
  const { profile } = await getSessionProfile();
  return NextResponse.redirect(publicUrl(profile ? homeFor(profile.role) : '/login', request));
}
