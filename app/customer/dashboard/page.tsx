import * as React from 'react';
import { getAuthUser } from '../../../lib/supabase/server';
import { createAdminClient } from '../../../lib/supabase/admin';
import { CustomerDashboardClient } from '../../../components/customer/customer-dashboard-client';

export const revalidate = 0; // Disable caching to show real-time account updates

export default async function CustomerDashboardPage() {
  let authUser = null;
  let userProfile = null;
  let subscriptions: any[] = [];
  let orders: any[] = [];
  let purchasedDomains: any[] = [];
  let licenseKeys: any[] = [];
  let notifications: any[] = [];

  try {
    authUser = await getAuthUser();

    if (authUser) {
      // Use service-role singleton client and run all 6 independent queries in parallel
      const supabaseAdmin = createAdminClient();

      const [
        profileRes,
        subsRes,
        ordersRes,
        domainsRes,
        licensesRes,
        notifsRes,
      ] = await Promise.all([
        supabaseAdmin
          .from('users')
          .select(`
            *,
            profiles (*)
          `)
          .eq('id', authUser.id)
          .single(),
        supabaseAdmin
          .from('subscriptions')
          .select(`
            *,
            products (name, price)
          `)
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('orders')
          .select(`
            *,
            order_items (
              *,
              products (
                slug,
                plugin_file_url
              )
            )
          `)
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('purchased_domains')
          .select(`
            *,
            products (name)
          `)
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('license_keys')
          .select('*')
          .eq('user_id', authUser.id),
        supabaseAdmin
          .from('notifications')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      userProfile = profileRes.data;
      subscriptions = subsRes.data || [];
      orders = ordersRes.data || [];
      purchasedDomains = domainsRes.data || [];
      licenseKeys = licensesRes.data || [];
      notifications = notifsRes.data || [];
    }
  } catch (error) {
    console.error('Failed to load customer dashboard data:', error);
  }

  if (!authUser) return null;

  return (
    <div className="space-y-6 flex flex-col justify-start">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Customer Portal
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Access your digital software products, active subscriptions, and profile credentials.
        </p>
      </div>

      <CustomerDashboardClient
        profile={userProfile}
        subscriptions={subscriptions || []}
        orders={orders || []}
        notifications={notifications || []}
        purchasedDomains={purchasedDomains || []}
        licenseKeys={licenseKeys || []}
      />
    </div>
  );
}
