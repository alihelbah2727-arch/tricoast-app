import React from 'react';
import { Link } from 'react-router-dom';
import {
  UserCheck, DollarSign, FileText, ShieldAlert, FileSignature,
  ShieldCheck, PackageSearch, BarChart2, Hammer, HardHat, AlertTriangle,
  UserX, Eye, Users, PhoneCall,
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

// New UI: one small link in a slim row (the description shows on hover).
function QuickLinkCard({ label, description, icon: Icon, to }) {
  return (
    <Link to={to} title={description || undefined} className="group inline-flex items-center gap-1.5 rounded-md border border-[#e7dfd1] bg-[#fbf9f4] px-2.5 py-1 text-[12.5px] font-medium text-[#17243a] transition-colors hover:border-[#17243a]/45 hover:bg-white">
      <Icon className="h-3.5 w-3.5 shrink-0 text-[#5b6577] group-hover:text-[#d95c2b]" />
      {label}
    </Link>
  );
}

/**
 * The dashboard's shortcuts: a slim row under the header. The role checks decide
 * which shortcuts each user sees.
 *
 * New UI: only pages that the top menu does NOT already show for that role are
 * listed here. Dropped because the menu has them: Scheduling Hub, Finance Hub,
 * Approvals, Purchasing Hub, Reporting, Operations, Sales, and (admin only) the
 * Reassignment Tool. Dropped as a duplicate: Manager Analytics (same page as
 * Manager Overview). A role with no shortcuts left gets no row at all.
 */
export default function DashboardQuickLinks({ user }) {
  const { t } = useLanguage();
  const role = user?.role;
  const isAdmin = role === 'admin';
  const isFinance = role === 'finance';
  const isFinanceLike = isFinance || role === 'contract_admin';
  const isSalesManager = role === 'sales_manager';
  const isEstimator = role === 'scheduling';
  const isDataAdmin = role === 'data_admin';
  const isSalesRep = role === 'user';
  const isPoOrderer = role === 'po_orderer';

  const hasAny = isAdmin || isFinanceLike || isSalesManager || isEstimator || isDataAdmin || isSalesRep || isPoOrderer;
  if (!hasAny) return null;

  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="text-[11px] font-bold uppercase tracking-wide text-[#5b6577]">{t('dash.section.quickAccess')}</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        {(isAdmin || isSalesManager || isDataAdmin) && (
          <QuickLinkCard label={t('dash.ql.managerOverview.label')} description={t('dash.ql.managerOverview.desc')} icon={UserCheck} to="/sales-manager" color="bg-blue-100 text-blue-700" />
        )}
        {isFinanceLike && (
          <QuickLinkCard label={t('dash.ql.paymentSummary.label')} description={t('dash.ql.paymentSummary.desc')} icon={DollarSign} to="/payment-summary" color="bg-emerald-100 text-emerald-700" />
        )}
        {isFinanceLike && (
          <QuickLinkCard label={t('dash.ql.subcontractorPayments.label')} description={t('dash.ql.subcontractorPayments.desc')} icon={HardHat} to="/subcontractor-payments" color="bg-amber-100 text-amber-700" />
        )}
        {isFinanceLike && (
          <QuickLinkCard label={t('dash.ql.invoiceReconciliation.label')} description={t('dash.ql.invoiceReconciliation.desc')} icon={FileText} to="/invoice-reconciliation" color="bg-blue-100 text-blue-700" />
        )}
        {isFinanceLike && (
          <QuickLinkCard label={t('dash.ql.paymentHolds.label')} description={t('dash.ql.paymentHolds.desc')} icon={ShieldAlert} to="/payment-holds" color="bg-rose-100 text-rose-700" />
        )}
        {isFinanceLike && (
          <QuickLinkCard label={t('dash.ql.signedContracts.label')} description={t('dash.ql.signedContracts.desc')} icon={FileSignature} to="/signed-contracts" color="bg-teal-100 text-teal-600" />
        )}
        {isPoOrderer && (
          <QuickLinkCard label={t('dash.ql.poTracking.label')} description={t('dash.ql.poTracking.desc')} icon={BarChart2} to="/po-tracking" color="bg-blue-100 text-blue-700" />
        )}
        {isPoOrderer && (
          <QuickLinkCard label={t('dash.ql.vendors.label')} description={t('dash.ql.vendors.desc')} icon={PackageSearch} to="/vendors" color="bg-amber-100 text-amber-700" />
        )}
        {isPoOrderer && (
          <QuickLinkCard label={t('dash.ql.invoiceReconciliation.label')} description={t('dash.ql.invoiceReconciliationPurchasing.desc')} icon={FileText} to="/invoice-reconciliation" color="bg-purple-100 text-purple-700" />
        )}
        {isPoOrderer && (
          <QuickLinkCard label={t('dash.ql.roughMaterialsAdvisor.label')} description={t('dash.ql.roughMaterialsAdvisor.desc')} icon={Hammer} to="/rough-materials-advisor" color="bg-amber-100 text-amber-700" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.warranties.label')} description={t('dash.ql.warranties.desc')} icon={ShieldCheck} to="/warranties" color="bg-indigo-100 text-indigo-700" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.subcontractors.label')} description={t('dash.ql.subcontractors.desc')} icon={HardHat} to="/subcontractors" color="bg-teal-100 text-teal-600" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.escalations.label')} description={t('dash.ql.escalations.desc')} icon={AlertTriangle} to="/escalations" color="bg-rose-100 text-rose-700" />
        )}
        {isSalesManager && (
          <QuickLinkCard label={t('dash.ql.reassignmentTool.label')} description={t('dash.ql.reassignmentTool.desc')} icon={UserX} to="/reassignment-tool" color="bg-rose-100 text-rose-700" />
        )}
        {(isAdmin || isSalesManager || isDataAdmin) && (
          <QuickLinkCard label={t('dash.ql.quoteEngagement.label')} description={t('dash.ql.quoteEngagement.desc')} icon={Eye} to="/quote-engagement" color="bg-sky-100 text-sky-700" />
        )}
        {(isAdmin || isSalesManager || isEstimator || isDataAdmin || isFinanceLike) && (
          <QuickLinkCard label={t('dash.ql.materialsAdvisor.label')} description={t('dash.ql.materialsAdvisor.desc')} icon={Hammer} to="/rough-materials-advisor" color="bg-amber-100 text-amber-700" />
        )}
        {isSalesRep && (
          <QuickLinkCard label={t('dash.ql.quoteEngagement.label')} description={t('dash.ql.quoteEngagement.desc')} icon={Eye} to="/quote-engagement" color="bg-sky-100 text-sky-700" />
        )}
        {isSalesRep && (
          <QuickLinkCard label={t('dash.ql.myCommission.label')} description={t('dash.ql.myCommission.desc')} icon={DollarSign} to="/sales?tab=commission" color="bg-emerald-100 text-emerald-700" />
        )}
        {isSalesRep && user?.email && (
          <QuickLinkCard label={t('dash.ql.myProfile.label')} description={t('dash.ql.myProfile.desc')} icon={Users} to={`/sales-rep/${encodeURIComponent(user.email)}`} color="bg-purple-100 text-purple-700" />
        )}
        {isSalesRep && (
          <QuickLinkCard label="AI Calling" description="Track your AI lead calls and queue" icon={PhoneCall} to="/ai-calling" color="bg-orange-100 text-orange-700" />
        )}
      </div>
    </section>
  );
}