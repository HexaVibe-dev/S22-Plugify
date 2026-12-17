import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';
import dns from 'dns';

// Force IPv4 resolution order to prevent IPv6 DNS stalls on Windows
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch (error) {
            // Can be ignored if called from a Server Component
          }
        },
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

/**
 * Request-memoized helper to resolve the authenticated Supabase user once per SSR request,
 * preventing duplicate Auth network round-trips across nested layouts and pages.
 */
export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data?.user ?? null;
});
