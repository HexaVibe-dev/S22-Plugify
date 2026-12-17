import * as React from 'react';
import { notFound } from 'next/navigation';
import { getAuthUser } from '../../../../../lib/supabase/server';
import { createAdminClient } from '../../../../../lib/supabase/admin';
import { PluginDetailsClient } from '../../../../../components/admin/plugin-details-client';

interface PageProps {
  params: Promise<{ id: string }>;
}

export const revalidate = 0; // Show real-time details

export default async function AdminPluginDetailsPage(props: PageProps) {
  const { id } = await props.params;

  const user = await getAuthUser();

  if (!user) {
    return notFound();
  }

  const supabaseAdmin = createAdminClient();

  // Verify admin role and fetch product + related plugin data in parallel
  const [
    dbUserRes,
    productRes,
    versionsRes,
    updateLogsRes,
    licensesCountRes,
    salesCountRes,
  ] = await Promise.all([
    supabaseAdmin
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single(),
    supabaseAdmin
      .from('products')
      .select('*')
      .eq('id', id)
      .single(),
    supabaseAdmin
      .from('plugin_versions')
      .select('*')
      .eq('plugin_id', id)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('plugin_update_logs')
      .select('*')
      .eq('plugin_id', id)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('license_keys')
      .select('*', { count: 'exact', head: true })
      .eq('product_id', id),
    supabaseAdmin
      .from('order_items')
      .select('*', { count: 'exact', head: true })
      .eq('product_id', id),
  ]);

  if (!dbUserRes.data || dbUserRes.data.role !== 'admin') {
    return notFound();
  }

  if (productRes.error || !productRes.data) {
    return notFound();
  }

  const product = productRes.data;
  const activeVersions = versionsRes.data || [];
  const updateLogs = updateLogsRes.data;
  const activeLicensesCount = licensesCountRes.count;
  const totalSalesCount = salesCountRes.count;

  // Fetch downloads for the versions
  let downloads: any[] = [];
  if (activeVersions.length > 0) {
    const versionIds = activeVersions.map((v) => v.id);
    const { data: dls } = await supabaseAdmin
      .from('plugin_downloads')
      .select(`
        *,
        plugin_versions (
          version
        )
      `)
      .in('version_id', versionIds)
      .order('created_at', { ascending: false });
    downloads = dls || [];
  }

  return (
    <div className="space-y-6">
      <PluginDetailsClient
        product={product}
        versions={activeVersions}
        downloads={downloads}
        updateLogs={updateLogs || []}
        activeLicensesCount={activeLicensesCount || 0}
        totalSalesCount={totalSalesCount || 0}
      />
    </div>
  );
}
