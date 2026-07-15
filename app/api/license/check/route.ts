import { NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { getDomainFromHeaders } from '../../../../lib/supabase/get-domain';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const licenseKey = searchParams.get('license_key') || searchParams.get('licenseKey');
  // Read domain from request headers, with a fallback to query params
  const domain = getDomainFromHeaders(request) || searchParams.get('domain');

  if (!licenseKey || !domain) {
    return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in query/headers) and domain (in query/headers) are required.' }, { status: 400 });
  }

  const trimmedLicenseKey = licenseKey.trim();
  const trimmedDomain = domain.trim().toLowerCase();

  const supabaseAdmin = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    // 1. Fetch license details
    const { data: license, error: licenseError } = await supabaseAdmin
      .from('license_keys')
      .select(`
        *,
        orders (
          id,
          status
        )
      `)
      .eq('license_key', trimmedLicenseKey)
      .single();

    if (licenseError || !license) {
      return NextResponse.json({ status: false, active: false, error: 'Invalid license key.' }, { status: 401 });
    }

    // Check expiration
    const now = new Date();
    if (license.expiry_date && new Date(license.expiry_date) < now) {
      return NextResponse.json({ status: false, active: false, error: 'License key has expired.' }, { status: 401 });
    }

    // Check order status
    const order = license.orders as any;
    if (!order || order.status !== 'paid') {
      return NextResponse.json({ status: false, active: false, error: 'Associated order is not valid.' }, { status: 401 });
    }

    // 2. Check if domain is registered in the slots and active
    const cleanDomain = (d: string) => {
      return d
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?/i, '')
        .replace(/\/+$/, '');
    };

    const isDomainMatching = (allowedRaw: string, reqRaw: string) => {
      const allowed = cleanDomain(allowedRaw);
      const req = cleanDomain(reqRaw);
      if (!allowed || !req) return false;
      if (allowed === req) return true;
      if (allowed.includes('/')) {
        return req === allowed || req.startsWith(allowed + '/');
      }
      return req.split('/')[0] === allowed;
    };

    const { data: dbDomains } = await supabaseAdmin
      .from('purchased_domains')
      .select('domain_name, is_active')
      .eq('order_id', order.id);

    let isDomainRegisteredAndActive = false;
    console.log('Domain Checking::', dbDomains)
    if (dbDomains && dbDomains.length > 0) {
      for (const slot of dbDomains) {
        if (slot.domain_name && slot.is_active && isDomainMatching(slot.domain_name, trimmedDomain)) {
          isDomainRegisteredAndActive = true;
          break;
        }
      }
    }

    if (isDomainRegisteredAndActive) {
      return NextResponse.json({ status: true, active: true, message: 'License key is active for this domain.' });
    } else {
      return NextResponse.json({ status: true, active: false, message: 'License key is valid but not activated for this domain.' });
    }

  } catch (error: any) {
    console.error('License check error:', error);
    return NextResponse.json({ status: false, active: false, error: 'Internal server error.' }, { status: 500 });
  }
}
