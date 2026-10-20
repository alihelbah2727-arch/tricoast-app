import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { exportToExcel } from '@/lib/exportExcel';
import { format } from 'date-fns';

/**
 * Exports the currently filtered Scheduling Hub jobs to an .xlsx workbook.
 * Each row is one job (quote) with all available scheduling, contact, scope,
 * trade, materials and payment details.
 */
export default function SchedulingExportButton({ jobs, label = 'Export to Excel' }) {
  const [busy, setBusy] = useState(false);

  const handleExport = async () => {
    if (!jobs || jobs.length === 0) return;
    setBusy(true);
    try {
      const headers = [
        'Quote #',
        'Customer',
        'Renovation Type',
        'Status',
        'Scheduling Status',
        'Store #',
        'Store Name',
        'District',
        'Region',
        'Property Type',
        'Customer Phone',
        'Customer Email',
        'Job Site Address',
        'City',
        'Postal Code',
        'Lockbox Code',
        'Parking Instructions',
        'Buzz Code',
        'Has Concierge',
        'Concierge Info',
        'Quote Date',
        'Sold Date',
        'Site Visit Date',
        'Customer Delivery Date',
        'Customer Delivery Time',
        'Customer Delivery Time End',
        'Customer Delivery Instructions',
        'Job Start Date',
        'Projected Duration',
        'Sales Rep',
        'Sales Rep Email',
        'Sales Rep Phone',
        'Project Manager',
        'Project Manager Email',
        'Senior PM',
        'Senior PM Email',
        'Scheduler',
        'Trade Contractors',
        'Trade Start Dates',
        'Job Accepted by Contractor',
        'Job Accepted At',
        'Job Accepted By',
        'Contractor Acceptance Verified',
        'Called Customer',
        'Called Tentative Start',
        'Called Confirmed Start',
        'Called Customer At',
        'Called Tentative Start At',
        'Called Confirmed Start At',
        'Scheduling Ready',
        'Scheduling Ready Missing',
        'Scheduling Notified',
        'Materials Completion Notified',
        'Scope Sent Trades',
        'Documentation Status',
        'Documentation Notes',
        'P1 Verified',
        'Payment 1 Date',
        'Payment 2 Verified',
        'Payment 2 Date',
        'Service Total',
        'Material Total',
        'Subtotal',
        'Tax Amount',
        'Total',
        'Management Fee',
        'Condo Charge',
        'Permit Amount',
        'Contingency Amount',
        'Add-On Type',
        'Parent Quote #',
        'Notes',
        'After Sold Notes',
        'Scope Change Flagged',
        'Scope Change Note',
        'Last Updated',
      ];

      const fmtDate = (v) => (v ? String(v).slice(0, 10) : '');
      const fmtBool = (v) => (v === true ? 'Yes' : v === false ? 'No' : '');
      const fmtObj = (o) => {
        if (!o || typeof o !== 'object') return '';
        return Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('; ');
      };
      const fmtArr = (a) => (Array.isArray(a) && a.length ? a.join('; ') : '');

      const rows = jobs.map((j) => {
        const q = j.quote || {};
        const r = j.report || {};
        const tc = q.trade_contractors;
        const tsd = q.trade_start_dates;
        return [
          q.quote_number || '',
          q.customer_name || '',
          q.renovation_type || '',
          q.status || '',
          j.schedStatus || '',
          q.store_number || '',
          q.store_name || '',
          q.district || '',
          q.region || '',
          q.property_type || '',
          q.customer_phone || '',
          q.customer_email || '',
          q.customer_address || '',
          q.customer_city || '',
          q.customer_postal_code || '',
          q.lockbox_code || '',
          q.parking_instructions || '',
          q.buzz_code || '',
          fmtBool(q.has_concierge),
          q.concierge_info || '',
          fmtDate(q.quote_date),
          fmtDate(q.sold_date),
          fmtDate(q.site_visit_date),
          fmtDate(q.customer_delivery_date),
          q.customer_delivery_time || '',
          q.customer_delivery_time_end || '',
          q.customer_delivery_instructions || '',
          fmtDate(q.job_start_date),
          q.projected_duration || '',
          q.sales_rep_name || '',
          q.sales_rep_email || '',
          q.sales_rep_phone || '',
          q.project_manager_name || '',
          q.project_manager_email || '',
          q.senior_project_manager_name || '',
          q.senior_project_manager_email || '',
          j.schedulerLabel || '',
          fmtObj(tc),
          fmtObj(tsd),
          fmtBool(q.job_accepted_by_contractor),
          q.job_accepted_at ? format(new Date(q.job_accepted_at), 'yyyy-MM-dd HH:mm') : '',
          q.job_accepted_by_name || '',
          fmtBool(q.contractor_acceptance_verified),
          fmtBool(q.called_customer),
          fmtBool(q.called_tentative_start),
          fmtBool(q.called_confirmed_start),
          q.called_customer_at ? format(new Date(q.called_customer_at), 'yyyy-MM-dd HH:mm') : '',
          q.called_tentative_start_at ? format(new Date(q.called_tentative_start_at), 'yyyy-MM-dd HH:mm') : '',
          q.called_confirmed_start_at ? format(new Date(q.called_confirmed_start_at), 'yyyy-MM-dd HH:mm') : '',
          fmtBool(q.scheduling_ready),
          q.scheduling_ready_missing || '',
          fmtBool(q.scheduling_notified),
          fmtBool(q.materials_completion_notified),
          fmtArr(q.scope_sent_trades),
          q.documentation_status || '',
          q.documentation_notes || '',
          fmtBool(r.payment_1_verified),
          fmtDate(r.payment_1_date),
          fmtBool(r.payment_2_verified),
          fmtDate(r.payment_2_date),
          q.service_total ?? 0,
          q.material_total ?? 0,
          q.subtotal ?? 0,
          q.tax_amount ?? 0,
          q.total ?? 0,
          q.management_fee_enabled ? (q.management_fee ?? 0) : 0,
          q.condo_charge_enabled ? (q.condo_charge ?? 0) : 0,
          q.permit_enabled ? (q.permit_amount ?? 0) : 0,
          q.contingency_enabled ? (q.contingency_amount ?? 0) : 0,
          j.addOnType || '',
          j.parentQuoteNumber || '',
          q.notes || '',
          q.after_sold_notes || '',
          fmtBool(q.scope_change_for_scheduling),
          q.scope_change_for_scheduling_note || '',
          q.updated_date ? format(new Date(q.updated_date), 'yyyy-MM-dd HH:mm') : '',
        ];
      });

      const stamp = format(new Date(), 'yyyy-MM-dd');
      exportToExcel(`Scheduling_Jobs_${stamp}`, [{ name: 'Scheduling Jobs', headers, rows }]);
    } finally {
      setBusy(false);
    }
  };

  const disabled = busy || !jobs || jobs.length === 0;

  return (
    <button
      onClick={handleExport}
      disabled={disabled}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-border bg-card text-muted-foreground hover:border-teal-400 hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      title={jobs && jobs.length === 0 ? 'No jobs to export' : 'Export the filtered jobs to Excel'}
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
      {label}
    </button>
  );
}