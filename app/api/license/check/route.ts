import { NextResponse } from 'next/server';
import { getDomainFromHeaders, isDomainMatching, isLocalhostDomain } from '../../../../lib/supabase/get-domain';
import { createAdminClient } from '../../../../lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const licenseKey = searchParams.get('license_key') || searchParams.get('licenseKey');
  const fallbackDomain = searchParams.get('domain') || searchParams.get('site_url') || searchParams.get('url');
  // Read domain from request headers, with a fallback to query params
  const domain = getDomainFromHeaders(request, fallbackDomain);

  if (!licenseKey || !domain) {
    return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in query/headers) and domain (in query/headers) are required.' }, { status: 400 });
  }

  const trimmedLicenseKey = licenseKey.trim();
  const trimmedDomain = domain.trim().toLowerCase();

  const supabaseAdmin = createAdminClient();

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

    // If request domain is localhost, allow check in test mode without checking purchased_domains table
    if (isLocalhostDomain(trimmedDomain)) {
      return NextResponse.json({
        status: true,
        active: true,
        mode: 'test',
        message: 'License key is active for localhost.'
      });
    }

    // 2. Check if domain is registered in the slots and active for live domains
    const { data: dbDomains } = await supabaseAdmin
      .from('purchased_domains')
      .select('domain_name, is_active')
      .eq('order_id', order.id);

    let isDomainRegisteredAndActive = false;
    if (dbDomains && dbDomains.length > 0) {
      for (const slot of dbDomains) {
        if (slot.domain_name && slot.is_active && isDomainMatching(slot.domain_name, trimmedDomain)) {
          isDomainRegisteredAndActive = true;
          break;
        }
      }
    }

    if (isDomainRegisteredAndActive) {
      return NextResponse.json({ status: true, active: true, mode: 'live', message: 'License key is active for this domain.' });
    } else {
      return NextResponse.json({ status: true, active: false, mode: 'live', message: 'License key is valid but not activated for this domain.' });
    }

  } catch (error: any) {
    console.error('License check error:', error);
    return NextResponse.json({ status: false, active: false, error: 'Internal server error.' }, { status: 500 });
  }
}
