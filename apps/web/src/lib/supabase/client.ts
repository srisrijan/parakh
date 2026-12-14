'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@parakh/core/types';

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** Browser client — anon key, RLS-bound. */
export function supabaseBrowser() {
  client ??= createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return client;
}
