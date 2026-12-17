import { NextResponse } from 'next/server';
import { createAdminClient } from '../../../../lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get('slug');
  const licenseKey = searchParams.get('license_key') || searchParams.get('licenseKey');

  if (!slug) {
    return NextResponse.json({ status: false, error: 'Slug parameter is required.' }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();

  try {
    const trimmedSlug = slug.trim().toLowerCase();

    // 1. Fetch product record
    const { data: product, error: productError } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('slug', trimmedSlug)
      .single();

    if (productError || !product) {
      return NextResponse.json({ status: false, error: 'Plugin not found.' }, { status: 404 });
    }

    const latestVersionStr = product.version || '1.0.0';

    // 2. Fetch version record details
    const { data: versionDetails } = await supabaseAdmin
      .from('plugin_versions')
      .select('*')
      .eq('plugin_id', product.id)
      .eq('version', latestVersionStr)
      .eq('status', 'published')
      .single();

    // Construct author HTML dynamically if author profile is provided
    let authorHtml = product.author || '';
    if (authorHtml && !authorHtml.startsWith('<a') && product.author_profile) {
      authorHtml = `<a href="${product.author_profile}">${authorHtml}</a>`;
    }

    // WordPress Details Modal response payload
    const responsePayload = {
      name: product.name,
      slug: trimmedSlug,
      version: latestVersionStr,
      author: authorHtml || '',
      author_profile: product.author_profile || '',
      homepage: product.homepage || '',
      requires: versionDetails?.requires_wp || product.requires_wp || '',
      tested: versionDetails?.tested_wp || product.tested_wp || '',
      requires_php: versionDetails?.requires_php || product.requires_php || '',
      download_link: versionDetails?.download_url || product.plugin_file_url || '',
      sections: {
        description: product.description || versionDetails?.description || '',
        changelog: versionDetails?.changelog ? `<ul>${versionDetails.changelog.split('\n').filter(Boolean).map((line: string) => `<li>${line.replace(/^[✔\-*\s]+/, '')}</li>`).join('')}</ul>` : ''
      }
    };

    return NextResponse.json(responsePayload, {
      headers: {
        // Cache plugin metadata on Vercel Edge CDN for 5 min, serve stale up to 1 hr while revalidating
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  } catch (error: any) {
    console.error('Plugin info endpoint internal error:', error);
    return NextResponse.json({ status: false, error: 'Internal server error.' }, { status: 500 });
  }
}
