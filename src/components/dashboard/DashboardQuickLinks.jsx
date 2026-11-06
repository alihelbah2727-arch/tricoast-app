import React from 'react';
import { Link } from 'react-router-dom';
import {
  UserCheck, CalendarClock, DollarSign, FileText, ShieldAlert, FileSignature,
  ShieldCheck, PackageSearch, BarChart2, Hammer, Wrench, HardHat, AlertTriangle,
  UserX, Eye, Users, PhoneCall, ArrowRight,
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

function QuickLinkCard({ label, description, icon: Icon, to, color }) {
  return (
    <Link to={to} className="block group">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-4 h-full transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/60 hover:border-slate-300">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${color} shrink-0 ring-1 ring-inset ring-white/50`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">{label}</p>
            {description && <p className="text-xs text-slate-400 mt-0.5 truncate">{description}</p>}
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 group-hover:translate-x-0.5 transition-all shrink-0" />
        </div>
      </div>
    </Link>
  );
}

/**
 * The dashboard's quick links panel. Sits as its own card beside Job Search on
 * wide screens; the role checks decide which shortcuts each user sees.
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

  return (
    <section className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm shadow-slate-200/40">
      <div className="flex items-center gap-2 mb-3">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">{t('dash.section.quickAccess')}</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1 gap-3">
        {(isAdmin || isSalesManager || isDataAdmin) && (
          <QuickLinkCard label={t('dash.ql.managerOverview.label')} description={t('dash.ql.managerOverview.desc')} icon={UserCheck} to="/sales-manager" color="bg-blue-100 text-blue-700" />
        )}
        {(isAdmin || isEstimator) && (
          <QuickLinkCard label={t('dash.ql.schedulingHub.label')} description={t('dash.ql.schedulingHub.desc')} icon={CalendarClock} to="/scheduling" color="bg-amber-100 text-amber-700" />
        )}
        {(isAdmin || isFinanceLike) && (
          <QuickLinkCard label={t('dash.ql.financeHub.label')} description={t('dash.ql.financeHub.desc')} icon={DollarSign} to="/finance" color="bg-purple-100 text-purple-700" />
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
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.approvals.label')} description={t('dash.ql.approvals.desc')} icon={ShieldCheck} to="/approvals" color="bg-red-100 text-red-700" />
        )}
        {(isAdmin || isPoOrderer) && (
          <QuickLinkCard label={t('dash.ql.purchasingHub.label')} description={t('dash.ql.purchasingHub.desc')} icon={PackageSearch} to="/purchasing" color="bg-teal-100 text-teal-600" />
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
        {(isAdmin || isFinance) && (
          <QuickLinkCard label={t('dash.ql.reporting.label')} description={t('dash.ql.reporting.desc')} icon={BarChart2} to="/reporting" color="bg-slate-100 text-slate-600" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.warranties.label')} description={t('dash.ql.warranties.desc')} icon={ShieldCheck} to="/warranties" color="bg-indigo-100 text-indigo-700" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.operationsDashboard.label')} description={t('dash.ql.operationsDashboard.desc')} icon={Wrench} to="/operations" color="bg-orange-100 text-orange-700" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.subcontractors.label')} description={t('dash.ql.subcontractors.desc')} icon={HardHat} to="/subcontractors" color="bg-teal-100 text-teal-600" />
        )}
        {isAdmin && (
          <QuickLinkCard label={t('dash.ql.escalations.label')} description={t('dash.ql.escalations.desc')} icon={AlertTriangle} to="/escalations" color="bg-rose-100 text-rose-700" />
        )}
        {(isAdmin || isSalesManager) && (
          <QuickLinkCard label={t('dash.ql.reassignmentTool.label')} description={t('dash.ql.reassignmentTool.desc')} icon={UserX} to="/reassignment-tool" color="bg-rose-100 text-rose-700" />
        )}
        {(isAdmin || isSalesManager || isDataAdmin) && (
          <QuickLinkCard label={t('dash.ql.quoteEngagement.label')} description={t('dash.ql.quoteEngagement.desc')} icon={Eye} to="/quote-engagement" color="bg-sky-100 text-sky-700" />
        )}
        {isSalesManager && (
          <QuickLinkCard label={t('dash.ql.managerAnalytics.label')} description={t('dash.ql.managerAnalytics.desc')} icon={BarChart2} to="/sales-manager" color="bg-purple-100 text-purple-700" />
        )}
        {(isAdmin || isSalesManager || isEstimator || isDataAdmin || isFinanceLike) && (
          <QuickLinkCard label={t('dash.ql.materialsAdvisor.label')} description={t('dash.ql.materialsAdvisor.desc')} icon={Hammer} to="/rough-materials-advisor" color="bg-amber-100 text-amber-700" />
        )}
        {isSalesRep && (
          <QuickLinkCard label={t('dash.ql.quoteEngagement.label')} description={t('dash.ql.quoteEngagement.desc')} icon={Eye} to="/quote-engagement" color="bg-sky-100 text-sky-700" />
        )}
        {isSalesRep && (
          <QuickLinkCard label={t('dash.ql.salesDashboard.label')} description={t('dash.ql.salesDashboard.desc')} icon={UserCheck} to="/sales" color="bg-blue-100 text-blue-700" />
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