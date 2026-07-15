'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { 
  ArrowLeft, Plus, Download, Edit2, Archive, Trash2, 
  Upload, Layers, Activity, Calendar, Award, CheckCircle2, 
  AlertTriangle, FileText, ChevronRight, Check, X, Shield, Globe
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '../ui/table';
import { Modal } from '../ui/modal';
import { ConfirmationModal } from '../ui/confirmation-modal';
import { useToast } from '../ui/toast';
import { createClient } from '../../lib/supabase/client';
import { uploadPluginZipAction, publishReleaseAction, getPluginDownloadUrlAction } from '../../app/actions/plugins';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, 
  Tooltip, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend
} from 'recharts';

interface ProductImage {
  id: string;
  image_url: string;
}

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  is_active: boolean;
  plugin_file_url?: string;
  slug?: string;
  version?: string;
  requires_wp?: string;
  tested_wp?: string;
  requires_php?: string;
  product_images?: ProductImage[];
}

interface PluginVersion {
  id: string;
  plugin_id: string;
  version: string;
  release_name: string;
  description: string;
  changelog: string;
  requires_wp: string;
  tested_wp: string;
  requires_php: string;
  release_date?: string;
  status: 'draft' | 'published' | 'archived';
  is_latest: boolean;
  download_url: string;
  file_path: string;
  created_at: string;
}

interface DownloadLog {
  id: string;
  created_at: string;
  ip_address: string;
  version_id: string;
  plugin_versions?: {
    version: string;
  };
}

interface UpdateLog {
  id: string;
  plugin_id: string;
  license_key_id: string | null;
  domain: string;
  ip_address: string;
  status: 'success' | 'failed';
  error_message: string | null;
  created_at: string;
}

interface PluginDetailsProps {
  product: Product;
  versions: PluginVersion[];
  downloads: DownloadLog[];
  updateLogs: UpdateLog[];
  activeLicensesCount: number;
  totalSalesCount: number;
}

export function PluginDetailsClient({
  product,
  versions,
  downloads,
  updateLogs,
  activeLicensesCount,
  totalSalesCount
}: PluginDetailsProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [productState, setProductState] = React.useState<Product>(product);

  // Tab switching state
  const [activeTab, setActiveTab] = React.useState('overview');

  // Prevent Recharts from rendering on SSR/initial hydration to avoid dimension errors
  const [isMounted, setIsMounted] = React.useState(false);
  React.useEffect(() => {
    setIsMounted(true);
  }, []);

  // Register Plugin State (for products with no plugin info yet)
  const [slugInput, setSlugInput] = React.useState(
    product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  );
  const [isRegistering, setIsRegistering] = React.useState(false);

  // New Version Release Form State
  const [relVersion, setRelVersion] = React.useState('');
  const [relName, setRelName] = React.useState('');
  const [relDesc, setRelDesc] = React.useState('');
  const [relChangelog, setRelChangelog] = React.useState('');
  const [relRequiresWp, setRelRequiresWp] = React.useState('5.0');
  const [relTestedWp, setRelTestedWp] = React.useState('6.5');
  const [relRequiresPhp, setRelRequiresPhp] = React.useState('7.4');
  const [relStatus, setRelStatus] = React.useState<'draft' | 'published'>('published');
  const [relFile, setRelFile] = React.useState<File | null>(null);
  const [isSubmittingRelease, setIsSubmittingRelease] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);

  // Modals state
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [editingVersion, setEditingVersion] = React.useState<PluginVersion | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = React.useState(false);

  // Confirmation Modals State
  const [deleteVersionId, setDeleteVersionId] = React.useState<string | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Edit version form state
  const [editName, setEditName] = React.useState('');
  const [editDesc, setEditDesc] = React.useState('');
  const [editChangelog, setEditChangelog] = React.useState('');
  const [editRequiresWp, setEditRequiresWp] = React.useState('');
  const [editTestedWp, setEditTestedWp] = React.useState('');
  const [editRequiresPhp, setEditRequiresPhp] = React.useState('');
  const [editStatus, setEditStatus] = React.useState<'draft' | 'published' | 'archived'>('published');

  // Clean form after release creation
  const resetReleaseForm = () => {
    setRelVersion('');
    setRelName('');
    setRelDesc('');
    setRelChangelog('');
    setRelRequiresWp('5.0');
    setRelTestedWp('6.5');
    setRelRequiresPhp('7.4');
    setRelStatus('published');
    setRelFile(null);
    setUploadProgress(0);
  };

  // 1. Initializing Plugin metadata (Onboarding slug config)
  const handleRegisterPlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slugInput.trim()) {
      showToast('Validation Error', 'error', 'Plugin Slug is required.');
      return;
    }
    
    setIsRegistering(true);
    const supabase = createClient();
    
    try {
      const { data, error } = await supabase
        .from('products')
        .update({
          slug: slugInput.trim().toLowerCase(),
          requires_wp: '5.0',
          tested_wp: '6.5',
          requires_php: '7.4',
          version: '0.0.0'
        })
        .eq('id', product.id)
        .select()
        .single();

      if (error) throw error;
      
      showToast('Plugin Initialized', 'success', 'Successfully registered version catalog.');
      setProductState(data);
      router.refresh();
    } catch (err: any) {
      showToast('Registration Failed', 'error', err.message || 'Failed to initialize plugin.');
    } finally {
      setIsRegistering(false);
    }
  };

  // 2. Handling File Upload & Release Publish
  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relVersion || !relName || !relFile) {
      showToast('Validation Error', 'error', 'Version, Release Name, and ZIP file are required.');
      return;
    }

    setIsSubmittingRelease(true);
    setUploadProgress(10);

    try {
      // Step A: Upload file directly via Server Action
      const uploadFormData = new FormData();
      uploadFormData.append('file', relFile);
      uploadFormData.append('slug', productState.slug!);
      uploadFormData.append('version', relVersion);

      setUploadProgress(30);
      const uploadResult = await uploadPluginZipAction(uploadFormData);

      if (!uploadResult.success || !uploadResult.filePath) {
        throw new Error(uploadResult.error || 'Failed to upload plugin zip.');
      }

      setUploadProgress(70);

      // Step B: Create release record directly via Server Action
      const releasePayload = {
        productId: product.id,
        slug: productState.slug!,
        version: relVersion,
        releaseName: relName,
        description: relDesc,
        changelog: relChangelog,
        requiresWp: relRequiresWp,
        testedWp: relTestedWp,
        requiresPhp: relRequiresPhp,
        status: relStatus,
        filePath: uploadResult.filePath
      };

      const releaseResult = await publishReleaseAction(releasePayload);
      if (!releaseResult.success) {
        throw new Error(releaseResult.error || 'Failed to publish release details.');
      }

      setUploadProgress(100);
      showToast(
        relStatus === 'published' ? 'Release Published' : 'Draft Saved',
        'success',
        relStatus === 'published' ? 'New update version is active!' : 'Release details saved successfully.'
      );
      resetReleaseForm();
      setActiveTab('releases');
      window.location.reload();
    } catch (err: any) {
      showToast('Publishing Failed', 'error', err.message);
    } finally {
      setIsSubmittingRelease(false);
    }
  };

  // 3. Opening Version Edit Modal
  const handleEditClick = (v: PluginVersion) => {
    setEditingVersion(v);
    setEditName(v.release_name);
    setEditDesc(v.description || '');
    setEditChangelog(v.changelog || '');
    setEditRequiresWp(v.requires_wp || '5.0');
    setEditTestedWp(v.tested_wp || '6.5');
    setEditRequiresPhp(v.requires_php || '7.4');
    setEditStatus(v.status);
    setIsEditModalOpen(true);
  };

  // Saving edited version fields
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVersion) return;

    setIsSubmittingEdit(true);
    const supabase = createClient();

    try {
      const updateData: any = {
        release_name: editName,
        description: editDesc,
        changelog: editChangelog,
        requires_wp: editRequiresWp,
        tested_wp: editTestedWp,
        requires_php: editRequiresPhp,
        status: editStatus
      };

      // If transitioning to published, update is_latest indicators
      if (editStatus === 'published' && editingVersion.status !== 'published') {
        // Mark all other versions of this plugin as is_latest = false
        await supabase
          .from('plugin_versions')
          .update({ is_latest: false })
          .eq('plugin_id', product.id);

        // Generate a 10-year signed URL from storage bucket
        const { data: signedData, error: signedError } = await supabase.storage
          .from('plugins')
          .createSignedUrl(editingVersion.file_path, 315360000); // 10 years expiration

        if (signedError || !signedData?.signedUrl) {
          throw new Error(signedError?.message || 'Failed to generate signed download link from storage.');
        }

        updateData.is_latest = true;
        updateData.download_url = signedData.signedUrl;

        // Update product table link and version fields
        await supabase
          .from('products')
          .update({ 
            plugin_file_url: updateData.download_url,
            version: editingVersion.version,
            requires_wp: editRequiresWp,
            tested_wp: editTestedWp,
            requires_php: editRequiresPhp
          })
          .eq('id', product.id);
      }

      const { error } = await supabase
        .from('plugin_versions')
        .update(updateData)
        .eq('id', editingVersion.id);

      if (error) throw error;

      showToast('Release Saved', 'success', 'Successfully updated version info.');
      setIsEditModalOpen(false);
      window.location.reload();
    } catch (err: any) {
      showToast('Save Failed', 'error', err.message || 'Error occurred while saving.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };



  // 5. Deleting Version
  const handleDeleteVersion = async () => {
    if (!deleteVersionId) return;

    const versionToDelete = versions.find(v => v.id === deleteVersionId);
    if (versionToDelete?.is_latest) {
      const otherPublished = versions.some(v => v.id !== deleteVersionId && v.status === 'published');
      if (!otherPublished) {
        showToast('Delete Blocked', 'error', 'Cannot delete the latest active release unless another published version exists.');
        setDeleteVersionId(null);
        return;
      }
    }

    setIsDeleting(true);
    const supabase = createClient();

    try {
      if (versionToDelete) {
        await supabase.storage.from('plugins').remove([versionToDelete.file_path]);
      }

      const { error } = await supabase
        .from('plugin_versions')
        .delete()
        .eq('id', deleteVersionId);

      if (error) throw error;

      showToast('Version Deleted', 'success', 'Successfully removed release record.');
      setDeleteVersionId(null);
      window.location.reload();
    } catch (err: any) {
      showToast('Delete Failed', 'error', err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  // 6. Analytics computation
  const activeVersion = versions.find(v => v.is_latest && v.status === 'published');
  const latestVersionStr = activeVersion ? activeVersion.version : 'None';

  // Group downloads by Version
  const downloadsByVersionData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    versions.forEach(v => {
      counts[v.version] = 0;
    });
    downloads.forEach(dl => {
      const ver = dl.plugin_versions?.version || 'Unknown';
      counts[ver] = (counts[ver] || 0) + 1;
    });

    return Object.entries(counts).map(([name, downloads]) => ({
      name,
      downloads
    })).reverse();
  }, [versions, downloads]);

  // Daily download trend data (last 7 days)
  const dailyDownloadsData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getMonth() + 1}/${d.getDate()}`;
      counts[key] = 0;
    }

    downloads.forEach(dl => {
      const date = new Date(dl.created_at);
      const key = `${date.getMonth() + 1}/${date.getDate()}`;
      if (counts[key] !== undefined) {
        counts[key]++;
      }
    });

    return Object.entries(counts).map(([name, downloads]) => ({
      name,
      downloads
    }));
  }, [downloads]);

  // Version adoption share (Pie Chart)
  const versionAdoptionData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    downloads.forEach(dl => {
      const ver = dl.plugin_versions?.version || 'Legacy';
      counts[ver] = (counts[ver] || 0) + 1;
    });

    const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#64748b'];

    return Object.entries(counts).map(([name, value], index) => ({
      name,
      value,
      color: COLORS[index % COLORS.length]
    }));
  }, [downloads]);

  const failedActivations = updateLogs.filter(
    log => log.status === 'failed'
  ).length;

  // Onboarding Setup View
  if (!productState.slug) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" href="/admin/products" className="h-8 border-slate-200">
            <ArrowLeft className="h-4 w-4" />
            Back to Catalog
          </Button>
        </div>

        <Card className="max-w-xl mx-auto border-dashed border-indigo-200 bg-indigo-50/10 p-4">
          <CardHeader className="text-center">
            <div className="mx-auto h-12 w-12 bg-indigo-100 text-indigo-650 rounded-2xl flex items-center justify-center mb-4">
              <Layers className="h-6 w-6 stroke-[2]" />
            </div>
            <CardTitle className="text-xl font-bold text-slate-800">WordPress Plugin Manager Setup</CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Initialize update version history, files storage, and licensing verification slots for this catalog product.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRegisterPlugin} className="space-y-4">
              <div className="space-y-1.5 text-left">
                <label className="text-xs font-semibold text-slate-600">Plugin Update Slug</label>
                <Input
                  placeholder="e.g. solution22-plugify-pro"
                  value={slugInput}
                  onChange={(e) => setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9\-]+/g, ''))}
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  The unique folder name slug defined inside your WordPress plugin headers (e.g. my-awesome-plugin).
                </p>
              </div>

              <Button type="submit" isLoading={isRegistering} className="w-full h-10 font-bold bg-indigo-600 text-white rounded-xl">
                Register & Configure Plugin
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8 select-none">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-slate-200/40">
        <div className="space-y-1.5 text-left">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" href="/admin/products" className="h-8 border-slate-200">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{productState.name}</h1>
            <Badge variant="success" className="rounded-md font-bold px-2 py-0.5 text-[9px] uppercase tracking-wider">
              {productState.is_active ? 'active' : 'inactive'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 font-mono">
            Slug: <span className="font-mono text-indigo-655 font-bold select-all bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">{productState.slug}</span>
          </p>
        </div>
        
        <div className="flex gap-2">
          {activeVersion && (
            <Button 
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  const res = await getPluginDownloadUrlAction({
                    slug: productState.slug!,
                    version: activeVersion.version
                  });
                  if (res.success && res.signedUrl) {
                    window.open(res.signedUrl, '_blank');
                  } else {
                    showToast('Download Error', 'error', res.error || 'Failed to get download URL.');
                  }
                } catch (err: any) {
                  showToast('Download Error', 'error', err.message);
                }
              }}
              className="h-9 text-xs border-slate-200 bg-white shadow-sm font-semibold"
            >
              <Download className="h-4 w-4 mr-1.5" />
              Download Latest ZIP
            </Button>
          )}
        </div>
      </div>

      {/* Quick KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border border-slate-150 p-4 shadow-[0_2px_8px_rgba(0,0,0,0.01)] text-left">
          <CardContent className="p-0 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 capitalize tracking-wider">Current Version</span>
              <p className="text-2xl font-bold text-slate-800">{latestVersionStr}</p>
            </div>
            <div className="h-9 w-9 bg-indigo-50 text-indigo-650 rounded-xl flex items-center justify-center">
              <Award className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border border-slate-150 p-4 shadow-[0_2px_8px_rgba(0,0,0,0.01)] text-left">
          <CardContent className="p-0 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 capitalize tracking-wider">Active Licenses</span>
              <p className="text-2xl font-bold text-slate-800">{activeLicensesCount}</p>
            </div>
            <div className="h-9 w-9 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
              <Shield className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border border-slate-150 p-4 shadow-[0_2px_8px_rgba(0,0,0,0.01)] text-left">
          <CardContent className="p-0 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 capitalize tracking-wider">Total Sales</span>
              <p className="text-2xl font-bold text-slate-800">{totalSalesCount}</p>
            </div>
            <div className="h-9 w-9 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border border-slate-150 p-4 shadow-[0_2px_8px_rgba(0,0,0,0.01)] text-left">
          <CardContent className="p-0 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 capitalize tracking-wider">Total Downloads</span>
              <p className="text-2xl font-bold text-slate-800">{downloads.length}</p>
            </div>
            <div className="h-9 w-9 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center">
              <Download className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Tab Panel */}
      <Tabs defaultValue="overview" value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-slate-100/80 p-1 border border-slate-200/40 rounded-xl flex gap-1.5 max-w-md">
          <TabsTrigger value="overview" className="flex-1 text-xs font-semibold py-2 rounded-lg cursor-pointer">
            <Activity className="h-3.5 w-3.5 mr-1.5" />
            Analytics
          </TabsTrigger>
          <TabsTrigger value="releases" className="flex-1 text-xs font-semibold py-2 rounded-lg cursor-pointer">
            <Layers className="h-3.5 w-3.5 mr-1.5" />
            Version History
          </TabsTrigger>
          <TabsTrigger value="new-release" className="flex-1 text-xs font-semibold py-2 rounded-lg cursor-pointer">
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New Release
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview & Analytics Charts */}
        <TabsContent value="overview" className="space-y-6 text-left">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Daily download trends */}
            <Card className="col-span-2 border border-slate-150 bg-white shadow-sm rounded-2xl">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-indigo-650" />
                  Daily Download Trends
                </CardTitle>
                <CardDescription className="text-[10px] text-slate-400">Total count of versions downloaded by users over the last 7 days.</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {isMounted ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dailyDownloadsData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.03)' }} />
                      <Line type="monotone" dataKey="downloads" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4, strokeWidth: 0, fill: '#6366f1' }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full w-full animate-pulse bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center text-xs text-slate-400 font-medium">Loading downloads graph...</div>
                )}
              </CardContent>
            </Card>

            {/* Version Adoption Share (Pie) */}
            <Card className="border border-slate-150 bg-white shadow-sm rounded-2xl">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-emerald-650" />
                  Version Adoption
                </CardTitle>
                <CardDescription className="text-[10px] text-slate-400">Ratio of version downloads across the plugin user base.</CardDescription>
              </CardHeader>
              <CardContent className="h-72 flex flex-col justify-center items-center">
                {versionAdoptionData.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No download data recorded yet.</p>
                ) : (
                  <>
                    <div className="h-48 w-full">
                      {isMounted ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={versionAdoptionData}
                              cx="50%"
                              cy="50%"
                              innerRadius={50}
                              outerRadius={75}
                              paddingAngle={4}
                              dataKey="value"
                            >
                              {versionAdoptionData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '12px' }} />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full w-full animate-pulse bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center text-xs text-slate-400 font-medium">Loading distribution...</div>
                      )}
                    </div>
                    {/* Legend */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center pt-2 max-h-16 overflow-y-auto w-full">
                      {versionAdoptionData.slice(0, 4).map((entry, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                          <span className="text-[9px] font-bold text-slate-600">v{entry.name} ({entry.value})</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Downloads count by version (Bar Chart) */}
            <Card className="col-span-2 border border-slate-150 bg-white shadow-sm rounded-2xl">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-blue-600" />
                  Downloads by Version
                </CardTitle>
                <CardDescription className="text-[10px] text-slate-400">Aggregated download counts for each released version.</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {downloadsByVersionData.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <p className="text-xs text-slate-400 italic">No version records to render.</p>
                  </div>
                ) : isMounted ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={downloadsByVersionData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '12px' }} />
                      <Bar dataKey="downloads" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={35}>
                        {downloadsByVersionData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.name === latestVersionStr ? '#6366f1' : '#cbd5e1'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full w-full animate-pulse bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center text-xs text-slate-400 font-medium">Loading graph...</div>
                )}
              </CardContent>
            </Card>

            {/* Verification Stats & Update Logs summary */}
            <Card className="border border-slate-150 bg-white shadow-sm rounded-2xl">
              <CardHeader>
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Shield className="h-4.5 w-4.5 text-indigo-650" />
                  Verification Summary
                </CardTitle>
                <CardDescription className="text-[10px] text-slate-400">Status logs from remote WordPress activation pings.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center p-3 bg-indigo-50/40 border border-indigo-100/30 rounded-xl">
                  <div className="space-y-0.5">
                    <p className="text-[9px] font-bold text-slate-400 capitalize">License Hits</p>
                    <p className="text-xl font-bold text-slate-800">{updateLogs.length}</p>
                  </div>
                  <Badge className="bg-indigo-600 text-white font-bold text-[9px] rounded-md px-1.5 py-0.5">Total Pings</Badge>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-emerald-50/50 border border-emerald-100/30 rounded-xl">
                    <p className="text-[8px] font-bold text-slate-400 capitalize">Successful</p>
                    <p className="text-lg font-bold text-emerald-700">{updateLogs.filter(l => l.status === 'success').length}</p>
                  </div>
                  <div className="p-3 bg-red-50/50 border border-red-100/30 rounded-xl">
                    <p className="text-[8px] font-bold text-slate-400 capitalize">Blocked / Denied</p>
                    <p className="text-lg font-bold text-red-655">{failedActivations}</p>
                  </div>
                </div>

                {/* Mini real-time activity log */}
                <div className="space-y-2 pt-1 text-left">
                  <p className="text-[9px] font-bold text-slate-400 capitalize">Recent Verification Logs</p>
                  <div className="space-y-1.5 max-h-24 overflow-y-auto">
                    {updateLogs.slice(0, 3).map((log, idx) => (
                      <div key={idx} className="flex justify-between items-center text-[8px] border-b border-slate-50 pb-1 font-mono">
                        <span className="font-semibold text-slate-600 truncate max-w-[80px]">{log.domain}</span>
                        <span className={`font-bold px-1 rounded-sm ${log.status === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{log.status}</span>
                      </div>
                    ))}
                    {updateLogs.length === 0 && (
                      <p className="text-[9px] text-slate-400 italic">No update logs recorded yet.</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: List of releases */}
        <TabsContent value="releases" className="space-y-4">
          <div className="overflow-hidden border border-slate-100 rounded-2xl bg-white shadow-[0_8px_30px_rgb(0,0,0,0.015)]">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/70 border-b border-slate-100 hover:bg-slate-50/70">
                  <TableHead className="font-bold text-slate-500 text-xs py-3.5 pl-4 text-left">Release Version</TableHead>
                  <TableHead className="font-bold text-slate-500 text-xs py-3.5 text-left">Description & Info</TableHead>
                  <TableHead className="font-bold text-slate-500 text-xs py-3.5 text-left">Compatibility</TableHead>
                  <TableHead className="font-bold text-slate-500 text-xs py-3.5 text-left">Status</TableHead>
                  <TableHead className="font-bold text-slate-500 text-xs py-3.5 text-right pr-4">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-100 text-left">
                {versions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center p-12 text-slate-400 text-xs font-semibold italic">
                      No release versions exist in history. Choose &quot;New Release&quot; to publish your first plugin package.
                    </TableCell>
                  </TableRow>
                ) : (
                  versions.map((v) => (
                    <TableRow key={v.id} className="hover:bg-slate-50/20 transition-colors">
                      <TableCell className="py-4 pl-4 font-mono font-bold text-slate-800 text-xs flex items-center gap-2">
                        v{v.version}
                        {v.is_latest && (
                          <Badge variant="success" className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider">Latest</Badge>
                        )}
                      </TableCell>
                      <TableCell className="py-4">
                        <div className="flex flex-col max-w-sm">
                          <span className="font-bold text-slate-800 text-xs leading-normal">{v.release_name}</span>
                          <span className="text-[10px] text-slate-400 truncate mt-0.5">{v.description || 'No description provided.'}</span>
                        </div>
                      </TableCell>
                      <TableCell className="py-4 text-[10px] text-slate-500 font-medium">
                        <div className="space-y-0.5 font-mono">
                          <p>WP Req: <span className="font-bold text-slate-700">v{v.requires_wp || '5.0'}</span></p>
                          <p>WP Tested: <span className="font-bold text-slate-700">v{v.tested_wp || '6.5'}</span></p>
                        </div>
                      </TableCell>
                      <TableCell className="py-4">
                        <Badge 
                          variant={v.status === 'published' ? 'success' : v.status === 'draft' ? 'secondary' : 'destructive'} 
                          className="capitalize text-[9px] font-bold px-2 py-0.5 rounded-md"
                        >
                          {v.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right py-4 pr-4 space-x-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleEditClick(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg text-[10px] font-bold"
                          title="Edit Details"
                        >
                          <Edit2 className="h-3 w-3" />
                          <span>Edit</span>
                        </Button>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDeleteVersionId(v.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-50 border border-red-200 text-red-650 hover:bg-red-100 rounded-lg text-[10px] font-bold"
                          title="Delete Version"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Tab 3: Create Release Form */}
        <TabsContent value="new-release" className="text-left">
          <Card className="border border-slate-150 bg-white shadow-sm rounded-2xl max-w-3xl mx-auto">
            <CardHeader className="border-b border-slate-100 pb-4">
              <CardTitle className="text-sm font-bold text-slate-800">Publish New Version Release</CardTitle>
              <CardDescription className="text-[10px] text-slate-400 mt-0.5">Upload a plugin ZIP archive and fill in compatibility criteria slots.</CardDescription>
            </CardHeader>
            <CardContent className="p-6">
              <form onSubmit={handlePublishRelease} className="space-y-6">
                
                {/* File Upload zone */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600 block">Plugin ZIP Archive</label>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files[0];
                      if (file && file.name.endsWith('.zip')) {
                        setRelFile(file);
                      } else {
                        showToast('Invalid file', 'error', 'Only .zip archives are allowed.');
                      }
                    }}
                    onClick={() => document.getElementById('rel-file-input')?.click()}
                    className="border-2 border-dashed border-slate-200 hover:border-slate-350 bg-slate-50/50 hover:bg-slate-50 p-6 rounded-2xl flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200"
                  >
                    <Upload className="h-8 w-8 text-slate-400 mb-2" />
                    <span className="text-xs font-bold text-slate-700">Drag WordPress plugin .zip here or click to browse</span>
                    <span className="text-[9px] text-slate-400 font-semibold mt-0.5">ZIP format (Max 50MB)</span>
                    <input 
                      id="rel-file-input" 
                      type="file" 
                      accept=".zip" 
                      className="hidden" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && file.name.endsWith('.zip')) setRelFile(file);
                      }} 
                    />
                  </div>

                  {relFile && (
                    <div className="flex justify-between items-center text-[10px] font-bold p-3.5 bg-indigo-50 border border-indigo-150 rounded-xl text-slate-650">
                      <div className="flex items-center gap-2 truncate">
                        <FileText className="h-4.5 w-4.5 text-indigo-650 shrink-0" />
                        <span className="truncate font-mono">{relFile.name} ({(relFile.size / (1024 * 1024)).toFixed(2)} MB)</span>
                      </div>
                      <button 
                        type="button" 
                        onClick={() => setRelFile(null)} 
                        className="text-red-650 hover:underline font-bold shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Version tag */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 block">Version Number (e.g. 1.1.0)</label>
                    <Input 
                      placeholder="e.g. 1.1.0" 
                      value={relVersion} 
                      onChange={(e) => setRelVersion(e.target.value)} 
                    />
                  </div>

                  {/* Release name */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 block">Release Name / Title</label>
                    <Input 
                      placeholder="e.g. Version 1.1.0 - Bug Fixes" 
                      value={relName} 
                      onChange={(e) => setRelName(e.target.value)} 
                    />
                  </div>
                </div>

                {/* Compatibility criteria */}
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 capitalize block">Requires WP</label>
                    <Input 
                      placeholder="e.g. 6.0" 
                      value={relRequiresWp} 
                      onChange={(e) => setRelRequiresWp(e.target.value)} 
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 capitalize block">Tested Up To WP</label>
                    <Input 
                      placeholder="e.g. 6.5" 
                      value={relTestedWp} 
                      onChange={(e) => setRelTestedWp(e.target.value)} 
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 capitalize block">Requires PHP</label>
                    <Input 
                      placeholder="e.g. 8.0" 
                      value={relRequiresPhp} 
                      onChange={(e) => setRelRequiresPhp(e.target.value)} 
                    />
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 block">Release Description (Optional)</label>
                  <textarea 
                    rows={2} 
                    placeholder="Short overview summary of this version's purpose..."
                    className="flex w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-inner"
                    value={relDesc} 
                    onChange={(e) => setRelDesc(e.target.value)}
                  />
                </div>

                {/* Changelog */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 block">Changelog Details (One item per line)</label>
                  <textarea 
                    rows={4} 
                    placeholder="✔ Fixed AJAX checkout issue&#10;✔ Added dashboard widgets&#10;✔ Performance optimization"
                    className="flex w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-inner font-mono"
                    value={relChangelog} 
                    onChange={(e) => setRelChangelog(e.target.value)}
                  />
                </div>

                {/* Release status */}
                <div className="flex items-center gap-4 bg-slate-50 border border-slate-100 p-4.5 rounded-2xl">
                  <span className="text-xs font-semibold text-slate-600">Release Mode:</span>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                      <input 
                        type="radio" 
                        name="relStatus" 
                        value="published" 
                        checked={relStatus === 'published'} 
                        onChange={() => setRelStatus('published')}
                        className="h-4 w-4 text-indigo-600 border-slate-200" 
                      />
                      <span>Publish Instantly</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                      <input 
                        type="radio" 
                        name="relStatus" 
                        value="draft" 
                        checked={relStatus === 'draft'} 
                        onChange={() => setRelStatus('draft')}
                        className="h-4 w-4 text-indigo-600 border-slate-200" 
                      />
                      <span>Save as Draft</span>
                    </label>
                  </div>
                </div>

                {isSubmittingRelease && (
                  <div className="space-y-2 pt-2">
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                    </div>
                    <p className="text-[10px] text-slate-400 font-semibold text-center font-mono">Uploading plugin ZIP package: {uploadProgress}%</p>
                  </div>
                )}

                <div className="pt-2">
                  <Button 
                    type="submit" 
                    isLoading={isSubmittingRelease} 
                    className="w-full h-11 bg-indigo-650 text-white rounded-2xl font-bold hover:bg-indigo-750 transition-all shadow-[0_4px_16px_rgba(99,102,241,0.2)] hover:scale-101 active:scale-99"
                  >
                    Save & Release Version
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Release Details Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Edit Version Details"
        size="lg"
      >
        {editingVersion && (
          <form onSubmit={handleSaveEdit} className="space-y-4 text-left p-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 capitalize block">Version (Static)</label>
                <Input disabled value={`v${editingVersion.version}`} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 block">Release Name</label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 capitalize block">Requires WP</label>
                <Input value={editRequiresWp} onChange={(e) => setEditRequiresWp(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 capitalize block">Tested WP</label>
                <Input value={editTestedWp} onChange={(e) => setEditTestedWp(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-400 capitalize block">Requires PHP</label>
                <Input value={editRequiresPhp} onChange={(e) => setEditRequiresPhp(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">Release Description</label>
              <textarea 
                rows={2}
                className="flex w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-inner"
                value={editDesc} 
                onChange={(e) => setEditDesc(e.target.value)} 
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">Changelog (One item per line)</label>
              <textarea 
                rows={4}
                className="flex w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-inner font-mono"
                value={editChangelog} 
                onChange={(e) => setEditChangelog(e.target.value)} 
              />
            </div>

            <div className="flex items-center gap-4 bg-slate-50 border border-slate-100 p-4 rounded-xl">
              <span className="text-xs font-semibold text-slate-600">Release Status:</span>
              <div className="flex gap-3">
                {['draft', 'published', 'archived'].map((statusOption) => (
                  <label key={statusOption} className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 capitalize">
                    <input 
                      type="radio" 
                      name="editStatus" 
                      value={statusOption} 
                      checked={editStatus === statusOption} 
                      onChange={() => setEditStatus(statusOption as any)}
                      className="h-4 w-4 text-indigo-650"
                    />
                    <span>{statusOption}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
              <Button type="submit" isLoading={isSubmittingEdit}>Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>



      {/* Confirmation Modal Delete */}
      <ConfirmationModal
        isOpen={deleteVersionId !== null}
        onClose={() => setDeleteVersionId(null)}
        onConfirm={handleDeleteVersion}
        title="Delete Release Version?"
        message="Are you sure you want to permanently delete this version record and remove its ZIP file archive from cloud storage?"
        confirmText="Delete"
        cancelText="Cancel"
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}
