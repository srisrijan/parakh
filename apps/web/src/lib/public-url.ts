import type { NextRequest } from 'next/server';

/**
 * Absolute URL on the host the browser actually used. Behind a proxy or tunnel
 * (e.g. cloudflared → localhost:3000) `request.url` reports the internal origin,
 * so redirects built from it would send users to localhost.
 */
export function publicUrl(path: string, request: NextRequest): URL {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ?? request.nextUrl.protocol.replace(':', '');
  return new URL(path, host ? `${proto}://${host}` : request.url);
}
