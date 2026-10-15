import React, { useState } from 'react';
import { Package, ClipboardList, PackageSearch, CheckCircle2, Building2, ReceiptText, Plus, FileText, RotateCcw, History, GitMerge, Hammer, PackagePlus, ListTree } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import MergePOsDialog from '@/components/materialorders/MergePOsDialog';
import PurchasingTreeHub from '@/components/purchasing/tree/PurchasingTreeHub';
import MaterialOrders from './MaterialOrders';
import MaterialsStatus from './MaterialsStatus';
import ArrivedMaterialsReport from './ArrivedMaterialsReport';
import PurchasingVendors from './PurchasingVendors';
import POTracking from './POTracking';
import InvoiceReconciliation from './InvoiceReconciliation';
import SoldQuotesList from '@/components/purchasing/SoldQuotesList';
import PurchasingActionItems from '@/components/purchasing/PurchasingActionItems';
import DailyBriefingSummary from '@/components/purchasing/DailyBriefingSummary';
import MaterialReturns from '@/components/purchasing/MaterialReturns';
import LatestMaterialEdits from '@/components/purchasing/LatestMaterialEdits';
import PurchasingRoughMaterials from '@/components/purchasing/PurchasingRoughMaterials';
import PurchasingMaterialRequests from '@/components/purchasing/PurchasingMaterialRequests';
import StandalonePOsTab from '@/components/purchasing/StandalonePOsTab';
import P1VerifiedTab from '@/components/purchasing/P1VerifiedTab';
import { BadgeCheck } from 'lucide-react';

const PRIMARY_TABS = [
  { id: 'tree',      label: 'Job Tree',              icon: ListTree },
  { id: 'standalone', label: 'Standalone POs',       icon: FileText },
  { id: 'orders',    label: 'Material Orders',       icon: Package },
  { id: 'pmreq',     label: 'PM Requests',           icon: PackagePlus },
  { id: 'rough',     label: 'Rough Materials',       icon: Hammer },
  { id: 'edits',     label: 'Material Edits',         icon: History },
  { id: 'sold',      label: 'Sold Quotes',            icon: FileText },
  { id: 'p1',        label: 'P1 Verified',            icon: BadgeCheck },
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

  const { data: purchaseOrders = [] } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
  });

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
      <DailyBriefingSummary onGoToRequests={setActiveTab} />

      {/* Action Items */}
      <PurchasingActionItems onTabChange={setActiveTab} />

      {/* Primary Tab Bar */}
      {renderTabBar(PRIMARY_TABS)}
      {/* Secondary Tab Bar */}
      {renderTabBar(SECONDARY_TABS)}

      {/* Tab Content */}
      <div className="pt-1">
        {activeTab === 'tree'    && <PurchasingTreeHub />}
        {activeTab === 'standalone' && <StandalonePOsTab />}
        {activeTab === 'orders'  && <MaterialOrders />}
        {activeTab === 'pmreq'   && <PurchasingMaterialRequests />}
        {activeTab === 'rough'   && <PurchasingRoughMaterials />}
        {activeTab === 'edits'   && <LatestMaterialEdits />}
        {activeTab === 'sold'    && <SoldQuotesList />}
        {activeTab === 'p1'      && <P1VerifiedTab />}
        {activeTab === 'po'      && <POTracking />}
        {activeTab === 'status'  && <MaterialsStatus />}
        {activeTab === 'arrived' && <ArrivedMaterialsReport />}
        {activeTab === 'recon'   && <InvoiceReconciliation />}
        {activeTab === 'returns' && <MaterialReturns />}
        {activeTab === 'vendors' && <PurchasingVendors />}
      </div>

      <MergePOsDialog
        open={showMergeDialog}
        onOpenChange={setShowMergeDialog}
        purchaseOrders={purchaseOrders}
      />
    </div>
  );
}