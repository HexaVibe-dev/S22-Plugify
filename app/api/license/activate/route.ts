import { NextResponse } from 'next/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { getDomainFromHeaders } from '../../../../lib/supabase/get-domain';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ status: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const domain = getDomainFromHeaders(request);
    const { license_key, licenseKey, email } = body;
    const incomingLicenseKey = license_key || licenseKey;

    if (!incomingLicenseKey || !domain) {
      return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in body) and domain (in request headers) are required.' }, { status: 400 });
    }

    const trimmedLicenseKey = incomingLicenseKey.trim();
    const trimmedDomain = domain.trim().toLowerCase();
    const trimmedEmail = email ? email.trim().toLowerCase() : null;

    const supabaseAdmin = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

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

    // 2. Fetch and manage domain slots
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
        console.log('slot::', slot)
        if (slot.domain_name && isDomainMatching(slot.domain_name, trimmedDomain)) {
          matchingSlot = slot;
          break;
        }
      }
    }
    console.log('Slot checking::', matchingSlot)

    if (!matchingSlot) {
      return NextResponse.json({ status: false, error: 'This domain is not registered for this license key.' }, { status: 400 });
    }

    if (matchingSlot.is_active) {
      return NextResponse.json({ status: true, message: 'License key already activated for this domain.' });
    }

    // Activate in the matching pre-registered slot
    const { error: updateError } = await supabaseAdmin
      .from('purchased_domains')
      .update({ is_active: true })
      .eq('id', matchingSlot.id);

    if (updateError) {
      return NextResponse.json({ status: false, error: 'Failed to save domain activation.' }, { status: 500 });
    }

    return NextResponse.json({ status: true, message: 'License key activated successfully.' });
  } catch (error: any) {
    console.error('License activation error:', error);
    return NextResponse.json({ status: false, error: 'Internal server error.' }, { status: 500 });
  }
}
