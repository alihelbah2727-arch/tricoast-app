import React, { useState, useEffect, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Settings, Plus, Trash2, GripVertical, Save, DollarSign, List, Wrench, RefreshCw, Store, Shield, Bot, GitCompare, Percent, CalendarClock, Sparkles, PhoneCall, GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
// Lazy-load all settings tab panels so opening Settings only downloads the
// active tab's code — not all 13 panels and their dependencies at once.
const FinancialSettings = lazy(() => import('@/components/settings/FinancialSettings'));
const SoftwareUpdatePanel = lazy(() => import('@/components/settings/SoftwareUpdatePanel'));
const SharePointExportPanel = lazy(() => import('@/components/settings/SharePointExportPanel'));
const ServiceCatalogSettings = lazy(() => import('@/components/settings/ServiceCatalogSettings'));
const PaymentNotificationSettings = lazy(() => import('@/components/settings/PaymentNotificationSettings'));
const NotificationRulesSettings = lazy(() => import('@/components/settings/NotificationRulesSettings'));
const StoreCatalogSettings = lazy(() => import('@/components/settings/StoreCatalogSettings'));
const CompetingQuoteStandardsSettings = lazy(() => import('@/components/settings/CompetingQuoteStandardsSettings'));
const SecuritySettings = lazy(() => import('@/components/settings/SecuritySettings'));
// Data-integrity audits live in the Security section: both are read-only
// production investigations, admin-only, same as the rest of this tab.
const DataIntegritySection = lazy(() => import('@/components/dashboard/DataIntegritySection'));
const MaterialLineItemRefAuditPanel = lazy(() => import('@/components/dashboard/MaterialLineItemRefAuditPanel'));
const IsmRecipientsSettings = lazy(() => import('@/components/settings/IsmRecipientsSettings'));
const NotificationCCSettings = lazy(() => import('@/components/settings/NotificationCCSettings'));
const WhatsNewSettings = lazy(() => import('@/components/settings/WhatsNewSettings'));
const AICallingSettings = lazy(() => import('@/components/settings/AICallingSettings'));
const GithubSyncSettings = lazy(() => import('@/components/settings/GithubSyncSettings'));
import { Link, useSearchParams } from 'react-router-dom';
const TaxRateSettings = lazy(() => import('@/pages/TaxRateSettings'));
const SchedulingTemplates = lazy(() => import('@/pages/SchedulingTemplates'));

const TABS = [
  { id: 'reno', label: 'Renovation Types', icon: List },
  { id: 'financial', label: 'Financial', icon: DollarSign },
  { id: 'taxes', label: 'Tax Rates', icon: Percent },
  { id: 'catalog', label: 'Service Catalog', icon: Wrench },
  { id: 'stores', label: 'Store Catalog', icon: Store },
  { id: 'scheduling', label: 'Scheduling Templates', icon: CalendarClock },
  { id: 'notifications', label: 'Notifications', icon: Settings },
  { id: 'competing', label: 'Quote Comparison', icon: GitCompare },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'ai-calling', label: 'AI Calling', icon: PhoneCall },
  { id: 'agent', label: 'Agent Learning', icon: Bot },
  { id: 'system', label: 'System', icon: RefreshCw },
  { id: 'whats-new', label: "What's New", icon: Sparkles },
  { id: 'github-sync', label: 'GitHub Sync', icon: GitBranch },
];

const DEFAULT_RENO_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];

const SETTING_KEY = 'renovation_types';

export default function SettingsPage() {
  const [types, setTypes] = useState([]);
  const [newType, setNewType] = useState('');
  const { user: currentUser } = useAuth();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'reno');
  const queryClient = useQueryClient();

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && TABS.some(x => x.id === t)) setActiveTab(t);
  }, [searchParams]);

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ['appSettings'],
    queryFn: () => base44.entities.AppSettings.filter({ key: SETTING_KEY }),
  });

  useEffect(() => {
    if (settings.length > 0) {
      try {
        setTypes(JSON.parse(settings[0].value));
      } catch {
        setTypes(DEFAULT_RENO_TYPES);
      }
    } else if (!isLoading) {
      setTypes(DEFAULT_RENO_TYPES);
    }
  }, [settings, isLoading]);

  const saveMutation = useMutation({
    mutationFn: async (updatedTypes) => {
      const value = JSON.stringify(updatedTypes);
      if (settings.length > 0) {
        return base44.entities.AppSettings.update(settings[0].id, { value });
      } else {
        return base44.entities.AppSettings.create({ key: SETTING_KEY, value });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appSettings'] });
      toast.success('Renovation types saved');
    },
  });

  const handleAdd = () => {
    const trimmed = newType.trim();
    if (!trimmed || types.includes(trimmed)) return;
    setTypes(prev => [...prev, trimmed]);
    setNewType('');
  };

  const handleDelete = (index) => {
    setTypes(prev => prev.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleAdd();
  };

  if (currentUser?.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Settings className="w-12 h-12 text-muted-foreground/40 mb-4" />
        <p className="text-muted-foreground">Admin access required to view settings.</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Settings className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-sm text-muted-foreground">Manage app configuration</p>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1 mb-6 bg-muted/50 p-1 rounded-xl">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === id
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'reno' && (
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-foreground mb-1">Renovation Types</h2>
          <p className="text-xs text-muted-foreground mb-5">These options appear in the Quote Builder and Leads form.</p>

          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <div className="space-y-2 mb-4">
                {types.map((type, index) => (
                  <div key={index} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                    <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="flex-1 text-sm font-medium">{type}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => handleDelete(index)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mb-6">
                <Input
                  placeholder="New renovation type..."
                  value={newType}
                  onChange={e => setNewType(e.target.value)}
                  onKeyDown={handleKeyDown}
                />
                <Button variant="outline" onClick={handleAdd} disabled={!newType.trim()} className="gap-1.5 shrink-0">
                  <Plus className="w-4 h-4" /> Add
                </Button>
              </div>
              <Button onClick={() => saveMutation.mutate(types)} disabled={saveMutation.isPending} className="gap-2 w-full">
                <Save className="w-4 h-4" />
                {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </>
          )}
        </Card>
      )}

      <Suspense fallback={<div className="flex justify-center py-20"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        {activeTab === 'financial' && <FinancialSettings />}
        {activeTab === 'taxes' && <TaxRateSettings />}
        {activeTab === 'catalog' && <ServiceCatalogSettings />}
        {activeTab === 'stores' && <StoreCatalogSettings />}
        {activeTab === 'scheduling' && <SchedulingTemplates />}
        {activeTab === 'notifications' && (
          <div className="space-y-8">
            <NotificationCCSettings />
            <NotificationRulesSettings />
            <PaymentNotificationSettings />
            <IsmRecipientsSettings />
          </div>
        )}
        {activeTab === 'competing' && <CompetingQuoteStandardsSettings />}
        {activeTab === 'security' && (
          <div className="space-y-6">
            <Card className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Shield className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Role PIN Management</h2>
                  <p className="text-sm text-muted-foreground">
                    Configure and manage PINs for each user role
                  </p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                Use the dedicated PIN management page to add, edit, or remove role-based PINs.
              </p>
              <Link to="/role-pin-management">
                <Button className="gap-2">
                  <Shield className="w-4 h-4" />
                  Open PIN Manager
                </Button>
              </Link>
            </Card>
            <SecuritySettings />
            <DataIntegritySection />
            <MaterialLineItemRefAuditPanel />
          </div>
        )}
        {activeTab === 'agent' && (
          <Card className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-primary/10">
                <Bot className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Agent Learning Notes</h2>
                <p className="text-sm text-muted-foreground">Manage rules and corrections for the Rough Materials Advisor agent</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Use the dedicated Agent Learning page to add, edit, or export learning rules.
            </p>
            <Link to="/agent-learning">
              <Button className="gap-2">
                <Bot className="w-4 h-4" />
                Open Agent Learning
              </Button>
            </Link>
          </Card>
        )}
        {activeTab === 'system' && (
          <div className="space-y-6">
            <SoftwareUpdatePanel />
<SharePointExportPanel />
          </div>
        )}
        {activeTab === 'ai-calling' && <AICallingSettings />}
        {activeTab === 'whats-new' && <WhatsNewSettings />}
        {activeTab === 'github-sync' && <GithubSyncSettings />}
      </Suspense>
    </div>
  );
}