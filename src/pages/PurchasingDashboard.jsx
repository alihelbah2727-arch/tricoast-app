import React, { useState } from 'react';
import { Package, ClipboardList, PackageSearch, CheckCircle2, Building2, ReceiptText, Plus, FileText, RotateCcw, History, CalendarClock, GitMerge, Hammer, PackagePlus, ListTree } from 'lucide-react';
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
import PurchasingChecklist from '@/components/purchasing/PurchasingChecklist';
import MaterialReturns from '@/components/purchasing/MaterialReturns';
import LatestMaterialEdits from '@/components/purchasing/LatestMaterialEdits';
import JobsWithStartDates from '@/components/purchasing/JobsWithStartDates';
import PurchasingRoughMaterials from '@/components/purchasing/PurchasingRoughMaterials';
import PurchasingMaterialRequests from '@/components/purchasing/PurchasingMaterialRequests';

const TABS = [
  { id: 'tree',      label: 'Job Tree',              icon: ListTree,         desc: 'Job-centred purchasing workflow' },
  { id: 'orders',    label: 'Material Orders',       icon: Package,          desc: 'POs & allowances' },
  { id: 'pmreq',     label: 'PM Requests',           icon: PackagePlus,       desc: 'Material requests from project managers' },
  { id: 'rough',     label: 'Rough Materials',       icon: Hammer,           desc: 'Generate & manage rough materials' },
  { id: 'edits',     label: 'Material Edits',         icon: History,          desc: 'Recent material changes on sold jobs' },
  { id: 'sold',      label: 'Sold Quotes',            icon: FileText,         desc: 'Sold quote details' },
  { id: 'po',        label: 'PO Tracking',            icon: ClipboardList,    desc: 'Order status' },
  { id: 'status',    label: 'Materials Status',       icon: PackageSearch,    desc: 'Completeness check' },
  { id: 'arrived',   label: 'Arrived Materials',      icon: CheckCircle2,     desc: 'On-site confirmations' },
  { id: 'recon',     label: 'Invoice Reconciliation', icon: ReceiptText,      desc: 'PO vs invoice' },
  { id: 'checklist', label: 'Checklist',              icon: CheckCircle2,     desc: 'Purchasing steps per job' },
  { id: 'start',     label: 'Start Dates',            icon: CalendarClock,    desc: 'Jobs with scheduled start dates' },
  { id: 'returns',   label: 'Returns',               icon: RotateCcw,        desc: 'Returned items & COGS credits' },
  { id: 'vendors',   label: 'Vendors',               icon: Building2,        desc: 'Directory & PO gen' },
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

  const active = TABS.find(t => t.id === activeTab);

  return (
    <div className="space-y-0 -mt-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold">Purchasing Hub</h1>
          <p className="text-sm text-muted-foreground mt-0.5">All purchasing tools in one place</p>
        </div>
        {(isAdmin || isPOOrderer) && (
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2" onClick={() => setShowMergeDialog(true)}>
              <GitMerge className="w-4 h-4" /> Merge POs
            </Button>
            <Button className="gap-2" onClick={() => navigate('/material-order-create')}>
              <Plus className="w-4 h-4" /> Create PO
            </Button>
          </div>
        )}
      </div>

      {/* Daily Briefing */}
      <DailyBriefingSummary onGoToRequests={setActiveTab} />

      {/* Action Items */}
      <PurchasingActionItems onTabChange={setActiveTab} />

      {/* Tab Bar */}
      <div className="flex gap-1 flex-wrap border-b mb-6 pb-0">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'tree'    && <PurchasingTreeHub />}
        {activeTab === 'orders'  && <MaterialOrders />}
        {activeTab === 'pmreq'   && <PurchasingMaterialRequests />}
        {activeTab === 'rough'   && <PurchasingRoughMaterials />}
        {activeTab === 'edits'   && <LatestMaterialEdits />}
        {activeTab === 'sold'    && <SoldQuotesList />}
        {activeTab === 'po'      && <POTracking />}
        {activeTab === 'status'  && <MaterialsStatus />}
        {activeTab === 'arrived' && <ArrivedMaterialsReport />}
        {activeTab === 'recon'   && <InvoiceReconciliation />}
        {activeTab === 'checklist' && <PurchasingChecklist />}
        {activeTab === 'start'    && <JobsWithStartDates />}
        {activeTab === 'returns'   && <MaterialReturns />}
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