import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import dns from 'dns';

// Force IPv4 resolution order to prevent 15-second IPv6 DNS stalls on Windows
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

let adminClient: SupabaseClient | null = null;

/**
 * Returns a singleton high-performance Supabase admin client with IPv4 preference,
 * fast 8s timeout, and single-retry fetch resiliency.
 * Reusing the client across warm Vercel invocations avoids repeated initialization overhead.
 */
export function createAdminClient(): SupabaseClient {
  if (!adminClient) {
    adminClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          fetch: async (url, options) => {
            try {
              return await fetch(url, {
                ...options,
                signal: options?.signal || AbortSignal.timeout(8000),
              });
            } catch (err: any) {
              if (
                err?.name === 'TimeoutError' ||
                err?.code === 'UND_ERR_CONNECT_TIMEOUT' ||
                err?.message?.includes('fetch failed')
              ) {
                return await fetch(url, {
                  ...options,
                  signal: AbortSignal.timeout(10000),
                });
              }
              throw err;
            }
          },
        },
      }
    );
  }
  return adminClient;
}
