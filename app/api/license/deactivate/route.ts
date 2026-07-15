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
    const { license_key, licenseKey } = body;
    const incomingLicenseKey = license_key || licenseKey;

    if (!incomingLicenseKey || !domain) {
      return NextResponse.json({ status: false, error: 'Missing required parameters. license_key (in body) and domain (in request headers) are required.' }, { status: 400 });
    }

    const trimmedLicenseKey = incomingLicenseKey.trim();
    const trimmedDomain = domain.trim().toLowerCase();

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

    // 2. Find and release matching domain slot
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

        return NextResponse.json({ status: true, message: 'License key deactivated successfully.' });
      }
    }

    return NextResponse.json({ status: false, error: 'License key is not active for this domain.' }, { status: 400 });
  } catch (error: any) {
    console.error('License deactivation error:', error);
    return NextResponse.json({ status: false, error: 'Internal server error.' }, { status: 500 });
  }
}
