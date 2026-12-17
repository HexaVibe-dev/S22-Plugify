import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

let publicClient: SupabaseClient | null = null;

/**
 * Cookie-free singleton Supabase client for public read-only queries.
 * Avoids calling `cookies()` in Server Components so pages can use Static/ISR caching on Vercel.
 */
export function createPublicClient(): SupabaseClient {
  if (!publicClient) {
    publicClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          fetch: (url, options) => {
            return fetch(url, {
              ...options,
              signal: options?.signal || AbortSignal.timeout(8000),
            });
          },
        },
      }
    );
  }
  return publicClient;
}
