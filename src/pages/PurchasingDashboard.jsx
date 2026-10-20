import React, { useState } from 'react';
import { Package, ClipboardList, PackageSearch, CheckCircle2, Building2, ReceiptText, Plus, FileText, RotateCcw, History, GitMerge, Hammer, PackagePlus, ListTree } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { usePurchasingMaterialOrders } from '@/lib/purchasingData';
import MergePOsDialog from '@/components/materialorders/MergePOsDialog';
import { Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
// Lazy-load tab content so the Purchasing Hub only downloads the active
// tab's code — not all 13 tabs and their transitive dependencies at once.
const PurchasingTreeHub = lazy(() => import('@/components/purchasing/tree/PurchasingTreeHub'));
const MaterialOrders = lazy(() => import('./MaterialOrders'));
const MaterialsStatus = lazy(() => import('./MaterialsStatus'));
const ArrivedMaterialsReport = lazy(() => import('./ArrivedMaterialsReport'));
const PurchasingVendors = lazy(() => import('./PurchasingVendors'));
const POTracking = lazy(() => import('./POTracking'));
const InvoiceReconciliation = lazy(() => import('./InvoiceReconciliation'));
const SoldQuotesList = lazy(() => import('@/components/purchasing/SoldQuotesList'));
const PurchasingActionItems = lazy(() => import('@/components/purchasing/PurchasingActionItems'));
const DailyBriefingSummary = lazy(() => import('@/components/purchasing/DailyBriefingSummary'));
const MaterialReturns = lazy(() => import('@/components/purchasing/MaterialReturns'));
const LatestMaterialEdits = lazy(() => import('@/components/purchasing/LatestMaterialEdits'));
const PurchasingRoughMaterials = lazy(() => import('@/components/purchasing/PurchasingRoughMaterials'));
const PurchasingMaterialRequests = lazy(() => import('@/components/purchasing/PurchasingMaterialRequests'));
const StandalonePOsTab = lazy(() => import('@/components/purchasing/StandalonePOsTab'));

const PRIMARY_TABS = [
  { id: 'tree',      label: 'Job Tree',              icon: ListTree },
  { id: 'standalone', label: 'Standalone POs',       icon: FileText },
  { id: 'orders',    label: 'Material Orders',       icon: Package },
  { id: 'pmreq',     label: 'PM Requests',           icon: PackagePlus },
  { id: 'rough',     label: 'Rough Materials',       icon: Hammer },
  { id: 'edits',     label: 'Material Edits',         icon: History },
  { id: 'sold',      label: 'Sold Quotes',            icon: FileText },
  { id: 'po',        label: 'PO Tracking',            icon: ClipboardList },
  { id: 'status',    label: 'Materials Status',       icon: PackageSearch },
];
const SECONDARY_TABS = [
  { id: 'arrived',   label: 'Arrived Materials',      icon: CheckCircle2 },
  { id: 'recon',     label: 'Invoice Reconciliation', icon: ReceiptText },
  { id: 'returns',   label: 'Returns',               icon: RotateCcw },
  { id: 'vendors',   label: 'Vendors',               icon: Building2 },
];

export default function PurchasingDashboard() {
  const [activeTab, setActiveTab] = useState('tree');
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isPOOrderer = user?.role === 'po_orderer';

  // Merge POs only needs the order list once the dialog is actually opened — it
  // used to download the collection on every visit to the Hub. It shares the
  // canonical orders key, so opening it is instant when a tab already loaded it.
  const { data: purchaseOrders = [] } = usePurchasingMaterialOrders({ enabled: showMergeDialog });

  const renderTabBar = (tabs) => (
    <div className="flex gap-0 flex-wrap border-b">
      {tabs.map(tab => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
              isActive
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-2 -mt-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold leading-tight">Purchasing Hub</h1>
          <p className="text-xs text-muted-foreground">All purchasing tools in one place</p>
        </div>
        {(isAdmin || isPOOrderer) && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={() => setShowMergeDialog(true)}>
              <GitMerge className="w-3.5 h-3.5" /> Merge POs
            </Button>
            <Button size="sm" className="gap-1.5 h-8" onClick={() => navigate('/material-order-create')}>
              <Plus className="w-3.5 h-3.5" /> Create PO
            </Button>
          </div>
        )}
      </div>

      {/* Daily Briefing */}
      <Suspense fallback={<div className="flex justify-center py-8"><div className="w-6 h-6 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        <DailyBriefingSummary onGoToRequests={setActiveTab} />
      </Suspense>

      {/* Action Items */}
      <Suspense fallback={<div className="flex justify-center py-8"><div className="w-6 h-6 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        <PurchasingActionItems onTabChange={setActiveTab} />
      </Suspense>

      {/* Primary Tab Bar */}
      {renderTabBar(PRIMARY_TABS)}
      {/* Secondary Tab Bar */}
      {renderTabBar(SECONDARY_TABS)}

      {/* Tab Content — lazy-loaded per tab */}
      <div className="pt-1">
        <Suspense fallback={<div className="flex justify-center py-20"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
          {activeTab === 'tree'    && <PurchasingTreeHub />}
          {activeTab === 'standalone' && <StandalonePOsTab />}
          {activeTab === 'orders'  && <MaterialOrders />}
          {activeTab === 'pmreq'   && <PurchasingMaterialRequests />}
          {activeTab === 'rough'   && <PurchasingRoughMaterials />}
          {activeTab === 'edits'   && <LatestMaterialEdits />}
          {activeTab === 'sold'    && <SoldQuotesList />}
          {activeTab === 'po'      && <POTracking />}
          {activeTab === 'status'  && <MaterialsStatus />}
          {activeTab === 'arrived' && <ArrivedMaterialsReport />}
          {activeTab === 'recon'   && <InvoiceReconciliation />}
          {activeTab === 'returns' && <MaterialReturns />}
          {activeTab === 'vendors' && <PurchasingVendors />}
        </Suspense>
      </div>

      <MergePOsDialog
        open={showMergeDialog}
        onOpenChange={setShowMergeDialog}
        purchaseOrders={purchaseOrders}
      />
    </div>
  );
}