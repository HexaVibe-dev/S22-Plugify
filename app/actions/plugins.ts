'use server';

import { createActionClient } from '../../lib/supabase/action';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { compareSemver } from '../../lib/semver';

// Helper to clean domain names (matching our original logic)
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

/**
 * 1. Action to upload a plugin zip file to Supabase Storage.
 * Run as Admin.
 */
export async function uploadPluginZipAction(formData: FormData) {
  const file = formData.get('file') as File | null;
  const slug = formData.get('slug') as string | null;
  const version = formData.get('version') as string | null;

  if (!file || !slug || !version) {
    return { success: false, error: 'Missing file, slug or version parameters.' };
  }

  const trimmedSlug = slug.trim().toLowerCase();
  const trimmedVersion = version.trim();
  const fileName = `${trimmedSlug}/${trimmedVersion}/plugin.zip`;

  const supabaseAdmin = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error } = await supabaseAdmin.storage
      .from('plugins')
      .upload(fileName, buffer, {
        contentType: 'application/zip',
        cacheControl: '3600',
        upsert: true
      });

    if (error) {
      console.error('Storage upload error:', error);
      return { success: false, error: `Failed to upload ZIP: ${error.message}` };
    }

    return { success: true, filePath: fileName };
  } catch (error: any) {
    console.error('Plugin upload error:', error);
    return { success: false, error: error.message || 'Internal server error.' };
  }
}

/**
 * 2. Action to publish a release.
 * Run as Admin.
 */
export async function publishReleaseAction(payload: {
  productId: string;
  slug: string;
  version: string;
  releaseName: string;
  description: string;
  changelog: string;
  requiresWp: string;
  testedWp: string;
  requiresPhp: string;
  status: string;
  filePath: string;
}) {
  const supabase = await createActionClient();

  try {
    // 1. Authenticate user and verify Admin role
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return { success: false, error: 'Unauthorized.' };
    }

    const supabaseAdmin = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: dbUser } = await supabaseAdmin
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (!dbUser || dbUser.role !== 'admin') {
      return { success: false, error: 'Unauthorized. Admin role required.' };
    }

    const {
      productId,
      slug,
      version,
      releaseName,
      description,
      changelog,
      requiresWp,
      testedWp,
      requiresPhp,
      status,
      filePath
    } = payload;

    if (!productId || !slug || !version || !releaseName || !status || !filePath) {
      return { success: false, error: 'Missing required parameters.' };
    }

    const trimmedSlug = slug.trim().toLowerCase();
    const trimmedVersion = version.trim();
    const trimmedReleaseName = releaseName.trim();

    // Verify parent product exists
    const { data: product, error: productError } = await supabaseAdmin
      .from('products')
      .select('id, name, description')
      .eq('id', productId)
      .single();

    if (productError || !product) {
      return { success: false, error: 'Parent product not found.' };
    }

    // Check if version already exists
    const { data: existingVersion } = await supabaseAdmin
      .from('plugin_versions')
      .select('id')
      .eq('plugin_id', productId)
      .eq('version', trimmedVersion)
      .single();

    if (existingVersion) {
      return { success: false, error: `Version ${trimmedVersion} has already been released.` };
    }

    const isPublished = status === 'published';
    let downloadUrl = null;

    if (isPublished) {
      // Generate a 10-year signed URL from storage bucket
      const { data: signedData, error: signedError } = await supabaseAdmin.storage
        .from('plugins')
        .createSignedUrl(filePath, 315360000); // 10 years expiration

      if (signedError || !signedData?.signedUrl) {
        console.error('Failed to create permanent signed URL for release:', signedError);
      } else {
        downloadUrl = signedData.signedUrl;
      }
    }

    // Insert new plugin version
    const { data: newVersion, error: createVersionError } = await supabaseAdmin
      .from('plugin_versions')
      .insert({
        plugin_id: productId,
        version: trimmedVersion,
        release_name: trimmedReleaseName,
        description: description || '',
        changelog: changelog || '',
        requires_wp: requiresWp || '',
        tested_wp: testedWp || '',
        requires_php: requiresPhp || '',
        status: status,
        file_path: filePath,
        is_latest: isPublished,
        download_url: downloadUrl
      })
      .select()
      .single();

    if (createVersionError || !newVersion) {
      return { success: false, error: `Failed to save release: ${createVersionError?.message}` };
    }

    if (isPublished) {
      // Mark all other versions of this product as is_latest = false
      await supabaseAdmin
        .from('plugin_versions')
        .update({ is_latest: false })
        .eq('plugin_id', productId)
        .neq('id', newVersion.id);

      // Update parent product details
      await supabaseAdmin
        .from('products')
        .update({
          plugin_file_url: downloadUrl,
          slug: trimmedSlug,
          version: trimmedVersion,
          requires_wp: requiresWp || '',
          tested_wp: testedWp || '',
          requires_php: requiresPhp || ''
        })
        .eq('id', productId);

      // Notify customers
      const { data: licenses } = await supabaseAdmin
        .from('license_keys')
        .select('user_id')
        .eq('product_id', productId);

      if (licenses && licenses.length > 0) {
        const userIds = Array.from(new Set(licenses.map((l: any) => l.user_id).filter(Boolean)));
        if (userIds.length > 0) {
          const notificationRows = userIds.map((uid) => ({
            user_id: uid,
            title: `New Update: ${product.name} v${trimmedVersion}`,
            message: `A new version v${trimmedVersion} has been published for ${product.name}. Changelog: ${changelog || 'Check the version timeline for changes.'}`,
            read: false
          }));

          const { error: notifError } = await supabaseAdmin
            .from('notifications')
            .insert(notificationRows);

          if (notifError) {
            console.error('Failed to notify customers of new release:', notifError);
          }
        }
      }
    }

    return { success: true, message: isPublished ? 'Release published successfully.' : 'Release saved as draft.', version: newVersion };
  } catch (error: any) {
    console.error('Plugin release error:', error);
    return { success: false, error: error.message || 'Internal server error.' };
  }
}

/**
 * 3. Action to validate license and get signed download URL.
 * Supports both Admin bypass and Customer validation.
 */
export async function getPluginDownloadUrlAction(payload: {
  slug: string;
  version: string;
  licenseKey?: string;
  domain?: string;
}) {
  const supabase = await createActionClient();

  try {
    const { slug, version, licenseKey, domain } = payload;
    if (!slug || !version) {
      return { success: false, error: 'Missing required parameters.' };
    }

    const trimmedSlug = slug.trim().toLowerCase();
    const trimmedVersion = version.trim();

    const supabaseAdmin = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Authenticate user
    const { data: { user } } = await supabase.auth.getUser();

    // Check if the user is an admin
    let isAdmin = false;
    if (user) {
      const { data: dbUser } = await supabaseAdmin
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single();
      if (dbUser?.role === 'admin') {
        isAdmin = true;
      }
    }

    // 2. Fetch product
    const { data: product, error: productError } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('slug', trimmedSlug)
      .single();

    if (productError || !product) {
      return { success: false, error: 'Plugin not found.' };
    }

    // If not admin, validate license key
    if (!isAdmin) {
      if (!licenseKey) {
        return { success: false, error: 'License key is required.' };
      }

      const trimmedLicenseKey = licenseKey.trim();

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
        return { success: false, error: 'Invalid license key.' };
      }

      if (license.product_id !== product.id) {
        return { success: false, error: 'License key product mismatch.' };
      }

      const now = new Date();
      if (license.expiry_date && new Date(license.expiry_date) < now) {
        return { success: false, error: 'License key has expired.' };
      }

      const order = license.orders as any;
      if (!order || order.status !== 'paid') {
        return { success: false, error: 'Associated order is not valid.' };
      }

      // Check domain activation (if domain is passed)
      if (domain) {
        const { data: dbDomains } = await supabaseAdmin
          .from('purchased_domains')
          .select('domain_name, is_active')
          .eq('order_id', order.id);

        let hasMatchingActiveDomain = false;
        if (dbDomains && dbDomains.length > 0) {
          for (const slot of dbDomains) {
            if (slot.domain_name && slot.is_active && isDomainMatching(slot.domain_name, domain)) {
              hasMatchingActiveDomain = true;
              break;
            }
          }
        }

        if (!hasMatchingActiveDomain) {
          return { success: false, error: 'License key is not active for this domain.' };
        }
      }
    }

    // 3. Fetch version details
    let versionQuery = supabaseAdmin
      .from('plugin_versions')
      .select('*')
      .eq('plugin_id', product.id)
      .eq('status', 'published');

    if (trimmedVersion === 'latest') {
      versionQuery = versionQuery.eq('is_latest', true);
    } else {
      versionQuery = versionQuery.eq('version', trimmedVersion);
    }

    const { data: versionRecord, error: versionError } = await versionQuery.single();

    if (versionError || !versionRecord) {
      return { success: false, error: `Requested version ${trimmedVersion} is not available.` };
    }

    // 4. Log download analytics (only for non-admins)
    if (!isAdmin) {
      await supabaseAdmin
        .from('plugin_downloads')
        .insert({
          version_id: versionRecord.id,
          ip_address: '127.0.0.1'
        });
    }

    // 5. Generate signed URL
    const { data: signedData, error: signedError } = await supabaseAdmin.storage
      .from('plugins')
      .createSignedUrl(versionRecord.file_path, 60);

    if (signedError || !signedData?.signedUrl) {
      return { success: false, error: 'Failed to access download file.' };
    }

    return { success: true, signedUrl: signedData.signedUrl };
  } catch (error: any) {
    console.error('Get plugin download URL error:', error);
    return { success: false, error: error.message || 'Internal server error.' };
  }
}
