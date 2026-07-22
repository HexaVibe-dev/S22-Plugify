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
    const { license_key, licenseKey, email } = body || {};
    const incomingLicenseKey = license_key || licenseKey;

    if (!incomingLicenseKey || !domain) {
      return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in body) and domain (in request headers or body) are required.' }, { status: 400 });
    }

    const trimmedLicenseKey = incomingLicenseKey.trim();
    const trimmedDomain = domain.trim().toLowerCase();
    const trimmedEmail = email ? email.trim().toLowerCase() : null;

    const supabaseAdmin = createAdminClient();

    // 1. Fetch license key details
    const { data: license, error: licenseError } = await supabaseAdmin
      .from('license_keys')
      .select(`
        *,
        orders (
          id,
          status,
          billing_email
        )
      `)
      .eq('license_key', trimmedLicenseKey)
      .single();

    if (licenseError || !license) {
      return NextResponse.json({ status: false, error: 'Invalid license key.' }, { status: 401 });
    }

    // Check expiration
    const now = new Date();
    if (license.expiry_date && new Date(license.expiry_date) < now) {
      return NextResponse.json({ status: false, error: 'License key has expired.' }, { status: 401 });
    }

    // Check order status
    const order = license.orders as any;
    if (!order || order.status !== 'paid') {
      return NextResponse.json({ status: false, error: 'Associated order is not valid.' }, { status: 401 });
    }

    // If email is passed, verify it matches the billing email
    if (trimmedEmail && order.billing_email?.trim().toLowerCase() !== trimmedEmail) {
      return NextResponse.json({ status: false, error: 'License email mismatch.' }, { status: 401 });
    }

    // If request domain is localhost, allow activation in test mode without checking purchased_domains table
    if (isLocalhostDomain(trimmedDomain)) {
      return NextResponse.json({
        status: true,
        mode: 'test',
        message: 'License key activated successfully.'
      });
    }

    // 2. Fetch and manage domain slots for live domains
    const { data: dbDomains, error: domainsError } = await supabaseAdmin
      .from('purchased_domains')
      .select('id, domain_name, is_active')
      .eq('order_id', order.id);

    if (domainsError) {
      return NextResponse.json({ status: false, error: 'Failed to verify domain slots.' }, { status: 500 });
    }

    let matchingSlot = null;
    if (dbDomains && dbDomains.length > 0) {
      for (const slot of dbDomains) {
        if (slot.domain_name && isDomainMatching(slot.domain_name, trimmedDomain)) {
          matchingSlot = slot;
          break;
        }
      }
    }

    if (!matchingSlot) {
      return NextResponse.json({ status: false, error: 'This domain is not registered for this license key.' }, { status: 400 });
    }

    if (matchingSlot.is_active) {
      return NextResponse.json({ status: true, mode: 'live', message: 'License key already activated for this domain.' });
    }

    // Activate in the matching pre-registered slot
    const { error: updateError } = await supabaseAdmin
      .from('purchased_domains')
      .update({ is_active: true })
      .eq('id', matchingSlot.id);

    if (updateError) {
      return NextResponse.json({ status: false, error: 'Failed to save domain activation.' }, { status: 500 });
    }

    return NextResponse.json({ status: true, mode: 'live', message: 'License key activated successfully.' });
  } catch (error: any) {
    console.error('License activation error:', error);
    return NextResponse.json({ status: false, error: 'Internal server error.' }, { status: 500 });
  }
}
