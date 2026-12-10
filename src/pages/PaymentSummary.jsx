import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, tubToShowerFlatAmount } from '@/lib/quoteUtils';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { DollarSign, AlertTriangle, CheckCircle2, Clock, Search, ShieldCheck, BadgeCheck, CreditCard, Lock, Wallet, XCircle, GitBranch, CalendarCheck, RefreshCw, Ban, MinusCircle, Plus, Paperclip, Loader2, X } from 'lucide-react';
import PaymentAgingBreakdown from '@/components/finance/PaymentAgingBreakdown';
import DeclinedPaymentDialog from '@/components/finance/DeclinedPaymentDialog';
import ConsultantCommissionPanel from '@/components/finance/ConsultantCommissionPanel';
import AddAddonDialog from '@/components/finance/AddAddonDialog';
import PaymentJobCard from '@/components/finance/PaymentJobCard';
import PaymentsExportButton from '@/components/finance/PaymentsExportButton';
import CancelledJobsList from '@/components/finance/CancelledJobsList';
import { differenceInDays } from 'date-fns';
import { toast } from 'sonner';


function StatusBadge({ received, outstanding }) {
  if (outstanding <= 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Paid in Full</span>;
  if (received > 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Partial</span>;
  return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Unpaid</span>;
}

export default function PaymentSummary() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('payments');
  const [cardSearch, setCardSearch] = useState('');
  const [markingPaidId, setMarkingPaidId] = useState(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [filterAging, setFilterAging] = useState(null);
  const [filterConsultantPaid, setFilterConsultantPaid] = useState('all');
  const [filterConfirmedStart, setFilterConfirmedStart] = useState('all');
  const [filterRenovationType, setFilterRenovationType] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [declinedDialog, setDeclinedDialog] = useState(null); // { row, paymentLabel, notesField, reprocessField }
  const [cancelDialog, setCancelDialog] = useState(null); // { row }
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [creditDialog, setCreditDialog] = useState(null); // { row, amount, description, fileName, fileUrl }
  const [creditSaving, setCreditSaving] = useState(false);
  const [creditUploading, setCreditUploading] = useState(false);
  const [addonDialog, setAddonDialog] = useState(null); // { row }

  const handleCreditFileUpload = async (file) => {
    if (!file) return;
    setCreditUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setCreditDialog(prev => prev ? { ...prev, fileName: file.name, fileUrl: file_url } : prev);
      toast.success('File attached');
    } catch (e) {
      toast.error('Failed to upload file: ' + (e?.message || 'Unknown error'));
    } finally {
      setCreditUploading(false);
    }
  };

  const { data: vaultEntries = [], isLoading: loadingVault } = useQuery({
    queryKey: ['card-vault'],
    queryFn: () => base44.entities.CustomerCardVault.list('-created_date', 500),
    enabled: activeTab === 'cards',
  });

  const { data: soldQuotes = [], isLoading: loadingSold } = useQuery({
    queryKey: ['payment-summary-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 2000),
  });

  const { data: paidQuotes = [], isLoading: loadingPaid } = useQuery({
    queryKey: ['payment-summary-paid'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 2000),
  });

  const { data: cancelledQuotes = [], isLoading: loadingCancelled } = useQuery({
    queryKey: ['payment-summary-cancelled'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Cancelled' }, '-cancelled_at', 2000),
  });

  const quotes = useMemo(() => [...soldQuotes, ...paidQuotes], [soldQuotes, paidQuotes]);
  const loadingQuotes = loadingSold || loadingPaid;

  // Payment records are loaded for the jobs actually on this page. Loading the
  // newest N reports globally dropped older jobs (thousands of reports exist),
  // which showed healthy jobs as "No payment amounts set".
  const reportQuoteIds = useMemo(
    () => Array.from(new Set([...quotes, ...cancelledQuotes].map(q => q.id).filter(Boolean))),
    [quotes, cancelledQuotes]
  );

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['payment-summary-reports', reportQuoteIds.length, reportQuoteIds[0], reportQuoteIds[reportQuoteIds.length - 1]],
    enabled: reportQuoteIds.length > 0,
    queryFn: async () => {
      const chunks = [];
      for (let i = 0; i < reportQuoteIds.length; i += 150) chunks.push(reportQuoteIds.slice(i, i + 150));
      const pages = await Promise.all(
        chunks.map(ids => base44.entities.QuoteReport.filter({ quote_id: { $in: ids } }, '-updated_date', 500))
      );
      return pages.flat();
    },
  });

  // Credit-back line items applied across add-on contracts (negative line items
  // prefixed "CREDIT — ") so each parent row can show its total credit applied.
  const { data: creditItems = { services: [], materials: [] } } = useQuery({
    queryKey: ['payment-summary-credits'],
    queryFn: async () => {
      const [services, materials] = await Promise.all([
        base44.entities.ServiceLineItem.list('-updated_date', 5000),
        base44.entities.MaterialLineItem.list('-updated_date', 5000),
      ]);
      return {
        services: services.filter(s => (s.line_item_name || '').startsWith('CREDIT — ')),
        materials: materials.filter(m => (m.material || '').startsWith('CREDIT — ')),
      };
    },
    staleTime: 60_000,
  });

  const creditByQuoteId = useMemo(() => {
    const map = {};
    creditItems.services.forEach(s => {
      map[s.quote_id] = (map[s.quote_id] || 0) + Math.abs(s.total_price || 0);
    });
    creditItems.materials.forEach(m => {
      map[m.quote_id] = (map[m.quote_id] || 0) + Math.abs((m.unit_price || 0) * (m.quantity || 1));
    });
    return map;
  }, [creditItems]);

  // Child add-on contracts keyed by parent_quote_id
  const addonQuoteMap = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      if (q.parent_quote_id) {
        if (!map[q.parent_quote_id]) map[q.parent_quote_id] = [];
        map[q.parent_quote_id].push(q);
      }
    });
    return map;
  }, [quotes]);

  // Some quotes have duplicate QuoteReport records. When duplicates exist,
  // prefer the report that actually has verification data (dates, verified
  // flags) over a newer-but-empty one — a stale duplicate created by
  // auto-population can have a later updated_date but no manual data.
  const reportMap = useMemo(() => {
    const hasData = (r) =>
      r.payment_1_verified || r.payment_2_verified || r.payment_3_verified ||
      r.payment_1_date || r.payment_2_date || r.payment_3_date ||
      r.addon_payment_verified;
    const map = {};
    reports.forEach(r => {
      const existing = map[r.quote_id];
      if (!existing) {
        map[r.quote_id] = r;
      } else {
        const rHas = hasData(r);
        const eHas = hasData(existing);
        if (rHas && !eHas) {
          map[r.quote_id] = r;
        } else if (!rHas && eHas) {
          // keep existing — it has data, the new one doesn't
        } else if (new Date(r.updated_date || 0) > new Date(existing.updated_date || 0)) {
          map[r.quote_id] = r;
        }
      }
    });
    return map;
  }, [reports]);

  const handleToggleVerified = async (reportId, field, currentValue, quoteId) => {
    if (!reportId) return;
    const newValue = !currentValue;
    await base44.functions.invoke('updateFinancialFields', {
      quote_id: quoteId,
      report_id: reportId,
      report_fields: { [field]: newValue },
    });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
    // P1's payment email and rough-materials generation are handled by the
    // entity-trigger workflows ("Send Payment Verification Email" and
    // "Generate Rough Materials on P1 Verified"), so we don't invoke them
    // here — doing so would duplicate the email + agent run.
    toast.success(!currentValue ? 'Payment verified' : 'Verification removed');
  };

  const handleMarkPaidInFull = async (row, e) => {
    e.stopPropagation();
    setMarkingPaidId(row.id);
    await base44.functions.invoke('updateFinancialFields', { quote_id: row.id, quote_fields: { status: 'Sold Paid in Full' } });
    // Refresh the sold + paid-in-full lists so the job moves out of the active
    // payments list into Archived Payments immediately.
    queryClient.invalidateQueries({ queryKey: ['payment-summary-sold'] });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-paid'] });
    toast.success('Marked as Paid in Full');
    setMarkingPaidId(null);
  };

  const handleCancelJob = async () => {
    if (!cancelDialog || !cancelReason.trim()) return;
    setCancelling(true);
    try {
      await base44.functions.invoke('cancelQuote', {
        quote_id: cancelDialog.row.id,
        cancellation_reason: cancelReason.trim(),
      });
      queryClient.invalidateQueries({ queryKey: ['payment-summary-sold'] });
      queryClient.invalidateQueries({ queryKey: ['payment-summary-paid'] });
      queryClient.invalidateQueries({ queryKey: ['payment-summary-cancelled'] });
      toast.success(`Job cancelled — ${cancelDialog?.row?.customerName || ''} (${cancelDialog?.row?.quoteNumber || ''})`);
      setCancelDialog(null);
      setCancelReason('');
    } catch (err) {
      toast.error('Failed to cancel job: ' + (err?.message || 'Unknown error'));
    } finally {
      setCancelling(false);
    }
  };

  const handleSetPaymentStatus = async (row, statusField, value) => {
    await base44.functions.invoke('updateFinancialFields', {
      quote_id: row.id,
      report_id: row.reportId || undefined,
      report_fields: { [statusField]: value },
    });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
    toast.success(value ? `Marked as ${value}` : 'Status cleared');
  };

  const handleSaveDeclinedInfo = async ({ notes, reprocessDate }) => {
    if (!declinedDialog) return;
    const { row, notesField, reprocessField } = declinedDialog;
    const updates = { [notesField]: notes, [reprocessField]: reprocessDate || null };
    await base44.functions.invoke('updateFinancialFields', {
      quote_id: row.id,
      report_id: row.reportId || undefined,
      report_fields: updates,
    });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
    toast.success('Decline notes saved');
  };

  // Manually add a credit to a quote. Persists as a negative "CREDIT — <desc>"
  // ServiceLineItem so it flows into the Credits card and credit aggregation.
  const handleAddCredit = async () => {
    if (!creditDialog) return;
    const amount = parseFloat(creditDialog.amount);
    if (!amount || amount <= 0) { toast.error('Enter a valid credit amount'); return; }
    const description = (creditDialog.description || '').trim() || 'Manual Credit';
    const row = creditDialog.row;
    const fileNote = creditDialog.fileUrl ? `\n\nAttachment: ${creditDialog.fileName} (${creditDialog.fileUrl})` : '';
    setCreditSaving(true);
    try {
      await base44.entities.ServiceLineItem.create({
        quote_id: row.id,
        line_item_name: `CREDIT — ${description}`,
        description: `Manual credit applied by ${user?.email || 'admin'}${fileNote}`,
        contractor_notes: creditDialog.fileUrl || undefined,
        quantity: 1,
        unit_price: -amount,
        total_price: -amount,
        is_custom: true,
        category: 'Credit',
        approval_status: 'Approved',
      });
      queryClient.invalidateQueries({ queryKey: ['payment-summary-credits'] });
      toast.success('Credit added');
      setCreditDialog(null);
    } catch (e) {
      toast.error('Failed to add credit: ' + (e?.message || 'unknown error'));
    } finally {
      setCreditSaving(false);
    }
  };

  const handleUpdateDate = async (row, field, value) => {
    await base44.functions.invoke('updateFinancialFields', {
      quote_id: row.id,
      report_id: row.reportId || undefined,
      report_fields: { [field]: value || null },
    });
    queryClient.invalidateQueries({ queryKey: ['payment-summary-reports'] });
    toast.success(value ? 'Payment date saved' : 'Payment date cleared');
  };

  const rows = useMemo(() => {
    return quotes.filter(q => !q.parent_quote_id).map(q => {
      const r = reportMap[q.id] || {};
      const p1 = r.payment_1_amount || 0;
      const p2 = r.payment_2_amount || 0;
      const p3 = r.payment_3_amount || 0;
      const collected = (r.payment_1_date ? p1 : 0) + (r.payment_2_date ? p2 : 0) + (r.payment_3_date ? p3 : 0);
      const pending = (!r.payment_1_date && p1 > 0 ? p1 : 0) + (!r.payment_2_date && p2 > 0 ? p2 : 0) + (!r.payment_3_date && p3 > 0 ? p3 : 0);
      const totalDefined = p1 + p2 + p3;
      // All installments collected = every defined payment has a date
      const allInstallmentsPaid = totalDefined > 0 &&
        (!p1 || r.payment_1_date) && (!p2 || r.payment_2_date) && (!p3 || r.payment_3_date);
      const outstanding = allInstallmentsPaid ? 0 : (q.total || 0) - collected;
      // Consultant commission base defaults to 9% when finance hasn't set one
      // (a non-zero stored percent OR commission_override_by_finance means finance
      // has). Finance can still edit the percent on the Quote anytime.
      const hasCommissionOverride = q.commission_override_by_finance === true;
      const storedCommissionPercent = q.commission_percent || 0;
      const effectiveCommissionPercent = hasCommissionOverride
        ? storedCommissionPercent
        : (storedCommissionPercent > 0 ? storedCommissionPercent : 9);
      // Commission amount: the stored commission_amount (recomputed by the
      // backend with the scoped Tub-to-Shower floor) is authoritative once set.
      // Fall back to the whole-quote rule only for quotes that have no stored
      // amount yet (freshly sold, pre-verification).
      const flatTubToShower = tubToShowerFlatAmount(q.total || 0, q.subtotal, q.renovation_type);
      const fallbackAmount = flatTubToShower !== null
        ? flatTubToShower
        : Math.round((q.subtotal || q.total || 0) * effectiveCommissionPercent) / 100;
      const effectiveCommissionAmount = (q.commission_amount && q.commission_amount > 0)
        ? q.commission_amount
        : fallbackAmount;
      const paymentSum = p1 + p2 + p3;
      const deriveCommissionPaid = (n, stored, verified) => {
        if (stored > 0) return stored;
        if (!verified || effectiveCommissionAmount <= 0) return 0;
        const pa = n === 1 ? p1 : n === 2 ? p2 : p3;
        if (paymentSum > 0) return pa > 0 ? Math.round((pa / paymentSum) * effectiveCommissionAmount * 100) / 100 : 0;
        return n === 1 ? effectiveCommissionAmount : 0;
      };
      return {
        id: q.id,
        quoteNumber: q.quote_number,
        customerName: q.customer_name,
        salesRepName: q.sales_rep_name || '—',
        renovationType: q.renovation_type || '—',
        quoteDateSold: q.sold_date || (q.updated_date ? q.updated_date.slice(0, 10) : q.quote_date) || null,
        jobStartDate: q.job_start_date || null,
        confirmedStartBooked: q.called_confirmed_start || false,
        status: q.status,
        total: q.total || 0,
        subtotal: q.subtotal || 0,
        consultantPaid: q.consultant_paid || false,
        consultantPaidDate: q.consultant_paid_date || null,
        consultantPaidBy: q.consultant_paid_by || null,
        commissionAmount: effectiveCommissionAmount,
        commissionPercent: effectiveCommissionPercent,
        commissionPaid1: deriveCommissionPaid(1, r.commission_paid_1 || 0, r.payment_1_verified || false),
        commissionPaid2: deriveCommissionPaid(2, r.commission_paid_2 || 0, r.payment_2_verified || false),
        commissionPaid3: deriveCommissionPaid(3, r.commission_paid_3 || 0, r.payment_3_verified || false),
        reportId: r.id,
        p1, p2, p3,
        p1Date: r.payment_1_date,
        p2Date: r.payment_2_date,
        p3Date: r.payment_3_date,
        p1Verified: r.payment_1_verified || false,
        p1Status: r.payment_1_status || '',
        p1DeclinedNotes: r.payment_1_declined_notes || '',
        p1ReprocessDate: r.payment_1_reprocess_date || '',
        p1EmailSent: r.payment_1_email_sent || false,
        p1EmailSentAt: r.payment_1_email_sent_at,
        p2Verified: r.payment_2_verified || false,
        p2Status: r.payment_2_status || '',
        p2DeclinedNotes: r.payment_2_declined_notes || '',
        p2ReprocessDate: r.payment_2_reprocess_date || '',
        p3Verified: r.payment_3_verified || false,
        p3Status: r.payment_3_status || '',
        p3DeclinedNotes: r.payment_3_declined_notes || '',
        p3ReprocessDate: r.payment_3_reprocess_date || '',
        customerEmail: q.customer_email || '',
        customerPhone: q.customer_phone || '',
        salesRepEmail: q.sales_rep_email || '',
        addonQuotes: addonQuoteMap[q.id] || [],
        addonTotal: (addonQuoteMap[q.id] || []).reduce((s, a) => s + (a.total || 0), 0),
        creditTotal: (creditByQuoteId[q.id] || 0) + (addonQuoteMap[q.id] || []).reduce((s, a) => s + (creditByQuoteId[a.id] || 0), 0),
        creditItemsByAddon: [
          ...(creditByQuoteId[q.id] > 0 ? [{ quote_id: q.id, quote_number: q.quote_number, credit: creditByQuoteId[q.id], is_parent: true }] : []),
          ...(addonQuoteMap[q.id] || [])
            .map(a => ({ quote_id: a.id, quote_number: a.quote_number, credit: creditByQuoteId[a.id] || 0, is_parent: false }))
            .filter(x => x.credit > 0),
        ],
        addonPaymentDate: r.addon_payment_date || null,
        addonPaymentVerified: r.addon_payment_verified || false,
        collected,
        pending,
        outstanding,
        totalDefined,
        paymentStatus: allInstallmentsPaid || outstanding <= 0 ? 'paid' : collected > 0 ? 'partial' : 'unpaid',
        agingBucket: (() => {
          // Only applies to projects with outstanding balance
          if (outstanding <= 0) return 'current';
          // Find the oldest unpaid installment date anchor: use sold_date (falls back to updated/quote date)
          const soldDate = q.sold_date
            ? new Date(q.sold_date)
            : q.updated_date
              ? new Date(q.updated_date.slice(0, 10))
              : q.quote_date ? new Date(q.quote_date) : null;
          if (!soldDate) return 'current';
          const days = differenceInDays(new Date(), soldDate);
          if (days <= 30) return 'current';
          if (days <= 60) return '1-30';
          if (days <= 90) return '31-60';
          return '60+';
        })(),
      };
    });
  }, [quotes, reportMap, addonQuoteMap, creditByQuoteId]);

  // A job leaves the active payment list for the Archived Payments tab only
  // when finance explicitly selects Paid in Full (quote status "Sold Paid in
  // Full"). Verifying P3 — which scheduling also uses as its "job complete"
  // marker — no longer archives the job here; clearing the Paid in Full status
  // (anywhere the quote status is editable) returns it to the active list.
  const isPaidInFull = (r) => r.status === 'Sold Paid in Full';
  const activeRows = useMemo(() => rows.filter(r => !isPaidInFull(r)), [rows]);
  const archivedRows = useMemo(() => rows.filter(r => isPaidInFull(r)), [rows]);

  const allReps = useMemo(() => [...new Set(activeRows.map(r => r.salesRepName).filter(n => n !== '—'))].sort(), [activeRows]);

  const allRenovationTypes = useMemo(
    () => [...new Set(activeRows.map(r => r.renovationType).filter(t => t && t !== '—'))].sort(),
    [activeRows]
  );

  const filtered = useMemo(() => {
    return activeRows.filter(r => {
      if (filterStatus === 'p1_verified' && !r.p1Verified) return false;
      else if (filterStatus === 'p2_verified' && !r.p2Verified) return false;
      else if (filterStatus === 'p2_unverified' && r.p2Verified) return false;
      else if (filterStatus === 'p3_verified' && !r.p3Verified) return false;
      else if (filterStatus === 'declined' && r.p1Status !== 'Declined' && r.p2Status !== 'Declined' && r.p3Status !== 'Declined') return false;
      else if (filterStatus === 'processed' && r.p1Status !== 'Processed' && r.p2Status !== 'Processed' && r.p3Status !== 'Processed') return false;
      else if (!['all','p1_verified','p2_verified','p2_unverified','p3_verified','declined','processed'].includes(filterStatus) && r.paymentStatus !== filterStatus) return false;
      if (filterRep !== 'all' && r.salesRepName !== filterRep) return false;
      if (filterRenovationType !== 'all' && r.renovationType !== filterRenovationType) return false;
      if (filterAging && r.agingBucket !== filterAging) return false;
      if (filterConsultantPaid === 'unpaid' && r.consultantPaid) return false;
      if (filterConsultantPaid === 'paid' && !r.consultantPaid) return false;
      if (filterConfirmedStart === 'confirmed' && !r.confirmedStartBooked) return false;
      if (filterConfirmedStart === 'not_confirmed' && r.confirmedStartBooked) return false;
      if (filterDateFrom && r.quoteDateSold && r.quoteDateSold < filterDateFrom) return false;
      if (filterDateTo && r.quoteDateSold && r.quoteDateSold > filterDateTo) return false;
      if (search) {
        const s = search.toLowerCase();
        if (!r.customerName?.toLowerCase().includes(s) && !r.quoteNumber?.toLowerCase().includes(s) && !r.salesRepName?.toLowerCase().includes(s)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (!a.quoteDateSold && !b.quoteDateSold) return 0;
      if (!a.quoteDateSold) return 1;
      if (!b.quoteDateSold) return -1;
      return new Date(b.quoteDateSold) - new Date(a.quoteDateSold);
    });
  }, [activeRows, filterStatus, filterRep, filterRenovationType, filterAging, filterConsultantPaid, filterConfirmedStart, filterDateFrom, filterDateTo, search]);

  const [archivedSearch, setArchivedSearch] = useState('');
  const archivedFiltered = useMemo(() => {
    return archivedRows.filter(r => {
      if (!archivedSearch) return true;
      const s = archivedSearch.toLowerCase();
      return r.customerName?.toLowerCase().includes(s) || r.quoteNumber?.toLowerCase().includes(s) || r.salesRepName?.toLowerCase().includes(s);
    }).sort((a, b) => {
      if (!a.p3Date && !b.p3Date) return 0;
      if (!a.p3Date) return 1;
      if (!b.p3Date) return -1;
      return new Date(b.p3Date) - new Date(a.p3Date);
    });
  }, [archivedRows, archivedSearch]);

  const kpis = useMemo(() => {
    const totalProjected = filtered.reduce((s, r) => s + r.total, 0);
    const totalCollected = filtered.reduce((s, r) => s + r.collected, 0);
    const totalOutstanding = filtered.reduce((s, r) => s + Math.max(r.outstanding, 0), 0);
    const paid = filtered.filter(r => r.paymentStatus === 'paid').length;
    const partial = filtered.filter(r => r.paymentStatus === 'partial').length;
    const unpaid = filtered.filter(r => r.paymentStatus === 'unpaid').length;
    const collectionRate = totalProjected > 0 ? ((totalCollected / totalProjected) * 100).toFixed(1) : '0.0';
    return { totalProjected, totalCollected, totalOutstanding, paid, partial, unpaid, collectionRate };
  }, [filtered]);

  // Chart data: collected vs outstanding by rep
  if (user?.role !== 'admin' && user?.role !== 'finance' && user?.role !== 'contract_admin') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
      </div>
    );
  }

  const isLoading = loadingQuotes || loadingReports;

  const filteredVault = vaultEntries.filter(v => {
    if (!cardSearch) return true;
    const s = cardSearch.toLowerCase();
    return v.customer_name?.toLowerCase().includes(s) || v.quote_number?.toLowerCase().includes(s) || v.cardholder_name?.toLowerCase().includes(s);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Payment Summary</h1>
          <p className="text-sm text-muted-foreground mt-1">Collected vs. outstanding payments across all active renovation projects</p>
        </div>
        <div className="flex gap-1 bg-muted p-1 rounded-lg">
          <button
            onClick={() => setActiveTab('payments')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'payments' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Payments
          </button>
          <button
            onClick={() => setActiveTab('cancelled')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${activeTab === 'cancelled' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Ban className="w-3.5 h-3.5" />
            Cancelled Jobs
          </button>
          <button
            onClick={() => setActiveTab('archived')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${activeTab === 'archived' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <BadgeCheck className="w-3.5 h-3.5" />
            Archived Payments
          </button>
          <button
            onClick={() => setActiveTab('cards')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${activeTab === 'cards' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Lock className="w-3.5 h-3.5" />
            Card Vault
          </button>
        </div>
      </div>

      {/* Card Vault Tab */}
      {activeTab === 'cards' && (
        <div className="space-y-4">
          <Card className="p-4 border-blue-200 bg-blue-50">
            <div className="flex items-center gap-2 text-blue-800 text-sm font-medium">
              <ShieldCheck className="w-4 h-4" />
              Finance & Admin Access Only — Encrypted card references stored via Stripe. No raw card numbers are stored.
            </div>
          </Card>
          <Card className="p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search by customer, quote #, or cardholder..." value={cardSearch} onChange={e => setCardSearch(e.target.value)} className="pl-9" />
            </div>
          </Card>
          {loadingVault ? (
            <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filteredVault.length === 0 ? (
            <Card className="p-16 text-center">
              <CreditCard className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground">No card details on file yet.</p>
            </Card>
          ) : (
            <>
            <Card className="overflow-hidden hidden md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Cardholder</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Card</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expiry</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVault.map(v => (
                      <tr key={v.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono font-medium text-primary">{v.quote_number || '—'}</td>
                        <td className="px-4 py-3 font-medium">{v.customer_name || '—'}</td>
                        <td className="px-4 py-3">{v.cardholder_name || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-muted-foreground" />
                            <span className="capitalize font-medium">{v.card_brand || 'Card'}</span>
                            <span className="font-mono text-muted-foreground">•••• {v.card_last4}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{v.card_exp_month}/{v.card_exp_year}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{v.submitted_at ? new Date(v.submitted_at).toLocaleString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            {/* Mobile card list */}
            <div className="md:hidden divide-y border-t">
              {filteredVault.map(v => (
                <div key={v.id} className="px-4 py-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-primary text-sm">{v.quote_number || '—'}</span>
                    <span className="font-medium text-sm">{v.customer_name || '—'}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{v.cardholder_name || '—'}</p>
                  <div className="flex items-center gap-2 text-xs">
                    <CreditCard className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="capitalize font-medium">{v.card_brand || 'Card'}</span>
                    <span className="font-mono text-muted-foreground">•••• {v.card_last4}</span>
                    <span className="text-muted-foreground">{v.card_exp_month}/{v.card_exp_year}</span>
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'payments' && <>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Project Value</p>
          <p className="text-xl font-bold">{formatCurrency(kpis.totalProjected)}</p>
          <p className="text-xs text-muted-foreground mt-1">{filtered.length} projects</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Collected</p>
          <p className="text-xl font-bold text-emerald-600">{formatCurrency(kpis.totalCollected)}</p>
          <p className="text-xs text-muted-foreground mt-1">{kpis.collectionRate}% collection rate</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Outstanding</p>
          <p className="text-xl font-bold text-amber-600">{formatCurrency(kpis.totalOutstanding)}</p>
          <p className="text-xs text-muted-foreground mt-1">{kpis.partial} partial · {kpis.unpaid} unpaid</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Paid in Full</p>
          <p className="text-xl font-bold text-primary">{kpis.paid}</p>
          <p className="text-xs text-muted-foreground mt-1">of {filtered.length} projects</p>
        </Card>
      </div>

      {/* Aging Breakdown */}
      <PaymentAgingBreakdown rows={activeRows} activeAging={filterAging} onAgingFilter={setFilterAging} />


      {/* Filters */}
      <Card className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by customer, quote #, or rep..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <PaymentsExportButton
            rows={filtered}
            filters={{
              status: filterStatus,
              rep: filterRep,
              renovationType: filterRenovationType,
              aging: filterAging,
              consultantPaid: filterConsultantPaid,
              confirmedStart: filterConfirmedStart,
              dateFrom: filterDateFrom,
              dateTo: filterDateTo,
              search,
            }}
          />
          <Button
            variant="outline"
            className="h-9 shrink-0 gap-1.5"
            onClick={() => navigate('/payment-mismatch-report')}
            title="Payments that do not match their quote price"
          >
            <AlertTriangle className="h-4 w-4" />
            <span className="hidden sm:inline">Price Mismatches</span>
          </Button>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="paid">Paid in Full</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
              <SelectItem value="p1_verified">P1 Verified</SelectItem>
              <SelectItem value="p2_verified">P2 Verified</SelectItem>
              <SelectItem value="p2_unverified">Not P2 Verified</SelectItem>
              <SelectItem value="p3_verified">P3 Verified</SelectItem>
              <SelectItem value="declined">Declined</SelectItem>
              <SelectItem value="processed">Processed</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterRep} onValueChange={setFilterRep}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reps</SelectItem>
              {allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterRenovationType} onValueChange={setFilterRenovationType}>
            <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Renovation Types</SelectItem>
              {allRenovationTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterConsultantPaid} onValueChange={setFilterConsultantPaid}>
            <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Consultant Payouts</SelectItem>
              <SelectItem value="unpaid">Consultant Unpaid</SelectItem>
              <SelectItem value="paid">Consultant Paid</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterConfirmedStart} onValueChange={setFilterConfirmedStart}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Start Status</SelectItem>
              <SelectItem value="confirmed">Confirmed Start ✓</SelectItem>
              <SelectItem value="not_confirmed">Not Confirmed</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5">
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground mb-0.5 px-1">Sold From</span>
              <input
                type="date"
                value={filterDateFrom}
                onChange={e => setFilterDateFrom(e.target.value)}
                className="h-9 w-full sm:w-40 text-sm border border-input rounded-md px-3 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                max={filterDateTo || undefined}
              />
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-muted-foreground mb-0.5 px-1">Sold To</span>
              <input
                type="date"
                value={filterDateTo}
                onChange={e => setFilterDateTo(e.target.value)}
                className="h-9 w-full sm:w-40 text-sm border border-input rounded-md px-3 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                min={filterDateFrom || undefined}
              />
            </div>
            {(filterDateFrom || filterDateTo) && (
              <button
                onClick={() => { setFilterDateFrom(''); setFilterDateTo(''); }}
                className="self-end h-9 px-2 text-xs text-muted-foreground hover:text-foreground border border-input rounded-md"
                title="Clear date filter"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Totals bar */}
      {!isLoading && filtered.length > 0 && (
        <div className="flex flex-wrap gap-4 px-1 text-sm">
          <span className="font-semibold">{filtered.length} projects</span>
          <span className="text-muted-foreground">Total: <span className="font-bold text-foreground">{formatCurrency(kpis.totalProjected)}</span></span>
          <span className="text-muted-foreground">Collected: <span className="font-bold text-emerald-600">{formatCurrency(kpis.totalCollected)}</span></span>
          <span className="text-muted-foreground">Outstanding: <span className="font-bold text-amber-600">{formatCurrency(kpis.totalOutstanding)}</span></span>
        </div>
      )}

      {/* Cards */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-16 text-center">
          <DollarSign className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">No projects match the current filters.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(row => (
            <PaymentJobCard
              key={row.id}
              row={row}
              onUpdateDate={handleUpdateDate}
              onSetPaymentStatus={handleSetPaymentStatus}
              onToggleVerified={handleToggleVerified}
              onMarkPaidInFull={handleMarkPaidInFull}
              onOpenCancel={(r) => { setCancelReason(''); setCancelDialog({ row: r }); }}
              onOpenCredit={(r) => setCreditDialog({ row: r, amount: '', description: '' })}
              onOpenDeclined={(r, paymentLabel, notesField, reprocessField, declinedNotes, reprocessDate) => setDeclinedDialog({ row: r, paymentLabel, notesField, reprocessField, declinedNotes, reprocessDate })}
              onOpenAddon={(r) => setAddonDialog({ row: r })}
              markingPaidId={markingPaidId}
              cancelling={cancelling}
            />
          ))}
        </div>
      )}

      </>}

      {/* Cancelled Jobs Tab */}
      {activeTab === 'cancelled' && (
        loadingCancelled ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <CancelledJobsList quotes={cancelledQuotes} reportMap={reportMap} />
        )
      )}

      {/* Archived Payments Tab — jobs marked Paid in Full */}
      {activeTab === 'archived' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5">
              <p className="text-xs text-muted-foreground mb-1">Archived (Paid in Full)</p>
              <p className="text-xl font-bold text-primary">{archivedFiltered.length}</p>
              <p className="text-xs text-muted-foreground mt-1">completed payment records</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted-foreground mb-1">Total Value</p>
              <p className="text-xl font-bold">{formatCurrency(archivedFiltered.reduce((s, r) => s + r.total, 0))}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted-foreground mb-1">Total Collected</p>
              <p className="text-xl font-bold text-emerald-600">{formatCurrency(archivedFiltered.reduce((s, r) => s + r.collected, 0))}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted-foreground mb-1">Outstanding Balance</p>
              <p className="text-xl font-bold text-amber-600">{formatCurrency(archivedFiltered.reduce((s, r) => s + Math.max(r.outstanding, 0), 0))}</p>
            </Card>
          </div>

          <Card className="p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search archived payments by customer, quote #, or rep..." value={archivedSearch} onChange={e => setArchivedSearch(e.target.value)} className="pl-9" />
            </div>
          </Card>

          {loadingQuotes ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : archivedFiltered.length === 0 ? (
            <Card className="p-16 text-center">
              <BadgeCheck className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground">No archived payments yet. Jobs move here once they are marked Paid in Full.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {archivedFiltered.map(row => (
                <PaymentJobCard
                  key={row.id}
                  row={row}
                  onUpdateDate={handleUpdateDate}
                  onSetPaymentStatus={handleSetPaymentStatus}
                  onToggleVerified={handleToggleVerified}
                  onMarkPaidInFull={handleMarkPaidInFull}
                  onOpenCancel={(r) => { setCancelReason(''); setCancelDialog({ row: r }); }}
                  onOpenCredit={(r) => setCreditDialog({ row: r, amount: '', description: '' })}
                  onOpenDeclined={(r, paymentLabel, notesField, reprocessField, declinedNotes, reprocessDate) => setDeclinedDialog({ row: r, paymentLabel, notesField, reprocessField, declinedNotes, reprocessDate })}
                  onOpenAddon={(r) => setAddonDialog({ row: r })}
                  markingPaidId={markingPaidId}
                  cancelling={cancelling}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <Dialog open={!!cancelDialog} onOpenChange={(open) => { if (!open) { setCancelDialog(null); setCancelReason(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-red-700">
              <Ban className="w-4 h-4" />
              Cancel Job — {cancelDialog?.row?.customerName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-sm text-muted-foreground">This will cancel quote <span className="font-mono font-medium text-foreground">{cancelDialog?.row?.quoteNumber}</span>. Please provide a reason for cancellation.</p>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Reason for Cancellation <span className="text-red-500">*</span></Label>
              <Textarea
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                placeholder="e.g. Customer requested cancellation, project no longer feasible..."
                className="text-sm resize-none"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setCancelDialog(null); setCancelReason(''); }}>Keep Job</Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!cancelReason.trim() || cancelling}
              onClick={handleCancelJob}
            >
              {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {declinedDialog && (
        <DeclinedPaymentDialog
          open={!!declinedDialog}
          onOpenChange={(open) => { if (!open) setDeclinedDialog(null); }}
          row={{ ...declinedDialog.row, declinedNotes: declinedDialog.declinedNotes, reprocessDate: declinedDialog.reprocessDate }}
          paymentLabel={declinedDialog.paymentLabel}
          onSave={handleSaveDeclinedInfo}
        />
      )}

      <Dialog open={!!creditDialog} onOpenChange={(open) => { if (!open) setCreditDialog(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-indigo-700">
              <MinusCircle className="w-4 h-4" />
              Add Credit — {creditDialog?.row?.customerName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-sm text-muted-foreground">Add a manual credit to <span className="font-mono font-medium text-foreground">{creditDialog?.row?.quoteNumber}</span>. It will appear on this job's Credits card and reduce the customer's outstanding balance by the entered amount.</p>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Credit Amount <span className="text-red-500">*</span></Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={creditDialog?.amount || ''}
                onChange={e => setCreditDialog(prev => prev ? { ...prev, amount: e.target.value } : prev)}
                placeholder="e.g. 250.00"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Description</Label>
              <Input
                value={creditDialog?.description || ''}
                onChange={e => setCreditDialog(prev => prev ? { ...prev, description: e.target.value } : prev)}
                placeholder="e.g. Goodwill, scope reduction..."
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Attachment</Label>
              {creditDialog?.fileUrl ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-muted/30">
                  <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="text-xs text-foreground truncate flex-1">{creditDialog.fileName}</span>
                  <button
                    onClick={() => setCreditDialog(prev => prev ? { ...prev, fileName: undefined, fileUrl: undefined } : prev)}
                    className="text-muted-foreground hover:text-red-600 transition-colors"
                    title="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-2 px-3 py-2 rounded-md border border-dashed border-input bg-muted/20 hover:bg-muted/40 cursor-pointer transition-colors">
                  {creditUploading ? (
                    <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin" />
                  ) : (
                    <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
                  )}
                  <span className="text-xs text-muted-foreground">
                    {creditUploading ? 'Uploading...' : 'Attach supporting document'}
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleCreditFileUpload(f); e.target.value = ''; }}
                  />
                </label>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreditDialog(null)}>Cancel</Button>
            <Button size="sm" disabled={creditSaving} onClick={handleAddCredit}>
              {creditSaving ? 'Saving...' : 'Add Credit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {addonDialog && (
        <AddAddonDialog
          open={!!addonDialog}
          onOpenChange={(open) => { if (!open) setAddonDialog(null); }}
          parentQuote={addonDialog.row}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['payment-summary-sold'] });
            queryClient.invalidateQueries({ queryKey: ['payment-summary-paid'] });
          }}
        />
      )}
    </div>
  );
}