import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const AUTH_ROUTES = new Set(['/signin', '/signup', '/forgot-password', '/reset-password']);

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isAuthRoute = AUTH_ROUTES.has(path);
  const isAdminRoute = path.startsWith('/admin');
  const isCustomerRoute = path.startsWith('/customer');

  // Fast-path: if there is no Supabase auth cookie at all, avoid creating a client
  // or making any network round-trip to Supabase Auth.
  const hasSupabaseCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (!hasSupabaseCookie) {
    if (isAdminRoute || isCustomerRoute) {
      const redirectUrl = new URL('/signin', request.url);
      redirectUrl.searchParams.set('redirectTo', path);
      return NextResponse.redirect(redirectUrl);
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
      global: {
        fetch: (url, options) => {
          return fetch(url, {
            ...options,
            signal: options?.signal || AbortSignal.timeout(10000),
          });
        },
      },
    }
  );

  let user = null;
  let role = 'customer';

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError) {
      if (
        authError.status === 400 ||
        authError.code?.includes('refresh_token') ||
        authError.message?.toLowerCase().includes('refresh token')
      ) {
        const sbCookies = request.cookies.getAll().filter((c) => c.name.startsWith('sb-'));
        sbCookies.forEach((c) => {
          request.cookies.delete(c.name);
        });

        response = NextResponse.next({
          request,
        });
        sbCookies.forEach((c) => {
          response.cookies.delete(c.name);
        });
      }
    }

    user = authData?.user || null;

    // Only query the users table for role when the route decision actually depends on role
    if (user && (isAdminRoute || isAuthRoute)) {
      const { data: dbUser } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single();
      role = dbUser?.role || 'customer';
    }
  } catch (err) {
    console.error('Supabase authentication or DB connection failed in proxy:', err);
  }

  if (user) {
    if (isAuthRoute) {
      const dest = role === 'admin' ? '/admin/dashboard' : '/customer/dashboard';
      return NextResponse.redirect(new URL(dest, request.url));
    }

    if (isAdminRoute && role !== 'admin') {
      return NextResponse.redirect(new URL('/customer/dashboard', request.url));
    }
  } else if (isAdminRoute || isCustomerRoute) {
    const redirectUrl = new URL('/signin', request.url);
    redirectUrl.searchParams.set('redirectTo', path);
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  // Only run proxy on protected and auth routes — skip public pages, static assets, and API routes
  matcher: [
    '/admin/:path*',
    '/customer/:path*',
    '/signin',
    '/signup',
    '/forgot-password',
    '/reset-password',
  ],
};
