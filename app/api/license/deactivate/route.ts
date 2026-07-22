import { NextResponse } from 'next/server';
import { getDomainFromHeaders, isDomainMatching, parseRequestBody, isLocalhostDomain } from '../../../../lib/supabase/get-domain';
import { createAdminClient } from '../../../../lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await parseRequestBody(request);
    const fallbackDomain =
      body?.domain ||
      body?.domain_name ||
      body?.site_url ||
      body?.home_url ||
      body?.url ||
      body?.site ||
      body?.website ||
      null;
    const domain = getDomainFromHeaders(request, fallbackDomain);
    const { license_key, licenseKey } = body || {};
    const incomingLicenseKey = license_key || licenseKey;

    if (!incomingLicenseKey || !domain) {
      return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in body) and domain (in request headers or body) are required.' }, { status: 400 });
    }

    const trimmedLicenseKey = incomingLicenseKey.trim();
    const trimmedDomain = domain.trim().toLowerCase();

    const supabaseAdmin = createAdminClient();

    // 1. Fetch license key details
    const { data: license, error: licenseError } = await supabaseAdmin
      .from('license_keys')
      .select(`
        *,
        orders (
          id
        )
      `)
      .eq('license_key', trimmedLicenseKey)
      .single();

    if (licenseError || !license) {
      return NextResponse.json({ status: false, error: 'Invalid license key.' }, { status: 401 });
    }

    const order = license.orders as any;
    if (!order) {
      return NextResponse.json({ status: false, error: 'Associated order not found.' }, { status: 404 });
    }

    // If request domain is localhost, allow deactivation in test mode without checking purchased_domains table
    if (isLocalhostDomain(trimmedDomain)) {
      return NextResponse.json({
        status: true,
        mode: 'test',
        message: 'License key deactivated successfully.'
      });
    }

    // 2. Find and release matching domain slot for live domains
    const { data: dbDomains } = await supabaseAdmin
      .from('purchased_domains')
      .select('id, domain_name, is_active')
      .eq('order_id', order.id);

    if (dbDomains && dbDomains.length > 0) {
      let matchingSlot = null;
      for (const slot of dbDomains) {
        if (slot.domain_name && isDomainMatching(slot.domain_name, trimmedDomain)) {
          matchingSlot = slot;
          break;
        }
      }

      if (matchingSlot) {
        // Deactivate by setting is_active to false
        const { error: updateError } = await supabaseAdmin
          .from('purchased_domains')
          .update({ is_active: false })
          .eq('id', matchingSlot.id);

        if (updateError) {
          return NextResponse.json({ status: false, error: 'Failed to release domain slot.' }, { status: 500 });
        }

        return NextResponse.json({ status: true, mode: 'live', message: 'License key deactivated successfully.' });
      }
    }

    return NextResponse.json({ status: false, error: 'License key is not active for this domain.' }, { status: 400 });
  } catch (error: any) {
    console.error('License deactivation error:', error);
    return NextResponse.json({ status: false, error: 'Internal server error.' }, { status: 500 });
  }
}
