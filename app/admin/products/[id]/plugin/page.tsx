import * as React from 'react';
import { notFound } from 'next/navigation';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient } from '../../../../../lib/supabase/server';
import { PluginDetailsClient } from '../../../../../components/admin/plugin-details-client';

interface PageProps {
  params: Promise<{ id: string }>;
}

export const revalidate = 0; // Show real-time details

export default async function AdminPluginDetailsPage(props: PageProps) {
  const { id } = await props.params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return notFound();
  }

  // Create service role client to query data
  const supabaseAdmin = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // 1. Fetch user role
  const { data: dbUser } = await supabaseAdmin
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!dbUser || dbUser.role !== 'admin') {
    return notFound();
  }

  // 2. Fetch product
  const { data: product, error: productError } = await supabaseAdmin
    .from('products')
    .select('*')
    .eq('id', id)
    .single();

  if (productError || !product) {
    return notFound();
  }

  // 3. Fetch version records
  const { data: versions } = await supabaseAdmin
    .from('plugin_versions')
    .select('*')
    .eq('plugin_id', id)
    .order('created_at', { ascending: false });

  const activeVersions = versions || [];

  // 4. Fetch downloads for the versions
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

  // 5. Fetch update logs
  const { data: updateLogs } = await supabaseAdmin
    .from('plugin_update_logs')
    .select('*')
    .eq('plugin_id', id)
    .order('created_at', { ascending: false });

  // 6. Fetch license count
  const { count: activeLicensesCount } = await supabaseAdmin
    .from('license_keys')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', id);

  // 7. Fetch sales count
  const { count: totalSalesCount } = await supabaseAdmin
    .from('order_items')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', id);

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
