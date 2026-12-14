import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import { publicUrl } from '@/lib/public-url';

const PROTECTED = ['/teacher', '/student', '/exam'];

export async function middleware(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;
  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + '/'))) {
    return NextResponse.redirect(publicUrl(`/login?next=${encodeURIComponent(path + request.nextUrl.search)}`, request));
  }
  return response;
}

export const config = {
  // Skip Next internals, static files and the public marketing page.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt)$).+)'],
};
