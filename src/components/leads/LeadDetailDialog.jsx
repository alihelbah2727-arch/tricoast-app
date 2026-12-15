// Lead detail dialog — full lead workspace (summary, activity, call history, quotes).
import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Phone, Mail, Calendar, MessageSquare, MapPin, UserCheck,
  Loader2, Send, PhoneCall, ArrowRight, Pencil, Save,
  User, FileText, ExternalLink, Image, Paperclip, Hammer, Inbox, Copy, Check, KeyRound, Eye, FilePlus2, CalendarPlus
} from 'lucide-react';
import QuoteEngagementWidget from '@/components/quote/QuoteEngagementWidget';
import { format, formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import { markCallPreQualified } from '@/lib/leadPreQualification';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { useAllUsers } from '@/lib/useAllUsers';
import LeadProjectSummary from '@/components/leads/LeadProjectSummary';
import LeadQuotePanel from '@/components/leads/LeadQuotePanel';
import MetaLeadAnswers from '@/components/leads/MetaLeadAnswers';
import { metaLeadType } from '@/lib/metaLead';
import LeadActivityPanel from '@/components/leads/LeadActivityPanel';
import { logSiteVisitChange } from '@/lib/siteVisitLog';
import LeadFilesTab from '@/components/leads/LeadFilesTab';
import ClosingReasonDialog from '@/components/leads/ClosingReasonDialog';
import { closingReasonsFor, requiresClosingReason } from '@/lib/closingReasons';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import QuickAddDialog from '@/components/calendar/QuickAddDialog';
import AICallActions from '@/components/leads/AICallActions';
import AICallHistory from '@/components/leads/AICallHistory';
import AICallHistorySummary from '@/components/leads/AICallHistorySummary';
import LeadPrintReport, { printLeadReport } from '@/components/leads/LeadPrintReport';
import LeadMoreMenu from '@/components/leads/LeadMoreMenu';
import LeadEmailThread from '@/components/leads/LeadEmailThread';
import LeadWorkflowStrip from '@/components/leads/LeadWorkflowStrip';
import LeadOverviewSidebar from '@/components/leads/LeadOverviewSidebar';
import LeadCustomerCard from '@/components/leads/LeadCustomerCard';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import LeadAssignmentHistory from '@/components/leads/LeadAssignmentHistory';
import LeadAddressLink from '@/components/leads/LeadAddressLink';
import { deriveLeadWorkflow } from '@/lib/leadWorkflow';
import { LEAD_TYPES, renovationTypesForLeadType } from '@/lib/leadTypeMap';
import { canAssignLeads, withoutLeadAssignment } from '@/lib/leadAssignment';
import { formatPersonName } from '@/lib/displayName';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-700',
};

const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];

const ACTIVITY_LABELS = {
  phone_call: 'Phone Call',
  text: 'Text Message',
  follow_up: 'Follow-up Scheduled',
  email: 'Email Sent',
  status_change: 'Status Changed',
  note: 'Note',
  material_shopping: 'Shopping for Materials with Customer',
};

const EMPTY_ACTION = { type: 'phone_call', title: '', notes: '', follow_up_date: '' };
const EMPTY_EMAIL = { subject: '', body: '' };

// Private leads track who captured them; other leads have no creator shown.
function creatorNameFromUser(allUsers, lead) {
  if (!lead?.is_private || !lead.created_by_id) return '';
  const user = (allUsers || []).find(u => u.id === lead.created_by_id);
  return user?.full_name || user?.email || '';
}

export default function LeadDetailDialog({ lead, open, onClose, currentUser, onLeadUpdate, allLeads = [], initialTab = 'overview' }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  // A quote selected from this lead opens in a compact panel right here
  // instead of navigating away to the full quote editor.
  const [inlineQuote, setInlineQuote] = useState(null);
  const [emailForm, setEmailForm] = useState(EMPTY_EMAIL);
  const [emailRecipient, setEmailRecipient] = useState('customer');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [copied, setCopied] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [activityAction, setActivityAction] = useState(null); // asks the Activity panel to open one of its actions
  const [sectionOpen, setSectionOpen] = useState(null); // 'dates' (from the step bar) or 'access' (from the customer card)
  const [showClosingReasonPrompt, setShowClosingReasonPrompt] = useState(false);
  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [notifyingRep, setNotifyingRep] = useState(false);
  const [creatingQuote, setCreatingQuote] = useState(false);
  const { data: allUsers = [] } = useAllUsers();
  // Consultants see who owns the lead but never change it — assignment is a
  // manager/admin decision (and the Lead entity's assignment fields are locked
  // to those roles at the field level).
  const canAssignRep = canAssignLeads(currentUser);
  // Assignment history is the accountability trail for the roles that can move a lead.
  const canViewAssignmentHistory = ['admin', 'sales_manager', 'data_admin'].includes(currentUser?.role || '');
  const assignedRepLabel = !editForm?.assigned_to_email
    ? 'Unassigned'
    : (formatPersonName(allUsers.find(u => u.email === editForm.assigned_to_email)?.full_name) || editForm.assigned_to_email);
  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 1000),
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab || 'overview');
      setInlineQuote(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!lead || !open) return;
    setEditForm({
      customer_name: lead.customer_name || '',
      assigned_to_email: lead.assigned_to_email || '',
      email: lead.email || '',
      phone: lead.phone || '',
      address: lead.address || '',
      city: lead.city || '',
      postal_code: lead.postal_code || '',
      region: lead.region || '',
      district: lead.district || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      lead_type: lead.lead_type || metaLeadType(lead),
      renovation_type: lead.renovation_type || metaLeadType(lead),
      project_type: lead.project_type || '',
      source: lead.source || '',
      lead_number: lead.lead_number || '',
      booking_id: lead.booking_id || '',
      notes: lead.notes || '',
    });
  }, [lead?.id, open]);

  // Backfill store_name & district from the Store Catalog when the form
  // carries a store_number but is missing the matching label info. Handles
  // leads that arrive with a parsed store number but no readable name/district
  // attached. Fires when the new form's store_number is set, when the catalog
  // finishes loading, or when a different lead is opened — never overwrites a
  // value the user already filled in.
  useEffect(() => {
    if (!editForm || !open) return;
    const sn = (editForm.store_number || '').trim();
    if (!sn) return;
    if (!Array.isArray(storeCatalog) || storeCatalog.length === 0) return;
    if (editForm.store_name && editForm.district) return;
    const match = storeCatalog.find(s => String(s.store_number).trim() === String(sn));
    if (!match) return;
    setEditForm(prev => ({
      ...prev,
      store_name: prev.store_name || match.store_name || '',
      district: prev.district || match.district || '',
    }));
  }, [editForm?.store_number, storeCatalog, lead?.id, open]);

  // New UI: details are edited in place on the Customer card. Only the changed field is written.
  const saveLeadFields = async (patch) => {
    const clean = { ...patch };
    if ('customer_name' in clean && !String(clean.customer_name || '').trim()) { toast.error('Customer name is required'); return false; }
    if ('email' in clean) clean.email = String(clean.email || '').trim().toLowerCase();
    if ('store_number' in clean) {
      // a known store number brings its name and district with it
      const match = (storeCatalog || []).find(st => String(st.store_number).trim() === String(clean.store_number).trim());
      if (match) { clean.store_name = match.store_name || ''; clean.district = match.district || ''; }
    }
    if ('lead_type' in clean && !renovationTypesForLeadType(clean.lead_type).includes(lead.renovation_type)) clean.renovation_type = '';
    const prevAssignee = (lead.assigned_to_email || '').trim().toLowerCase();
    let repUser = null;
    if ('assigned_to_email' in clean) {
      if (!canAssignRep) { toast.error('Only a manager or admin can change the assigned consultant.'); return false; }
      repUser = allUsers.find(u => u.email === clean.assigned_to_email) || null;
      clean.assigned_to_name = repUser?.full_name || repUser?.email || '';
    }
    try {
      await base44.entities.Lead.update(lead.id, clean);
      onLeadUpdate();
      toast.success('Saved');
    } catch (err) {
      toast.error('Could not save: ' + (err?.message || err));
      return false;
    }
    // Keep the linked quotes' customer details in step with the lead.
    if (['customer_name', 'phone', 'email', 'address', 'city', 'postal_code'].some(k => k in clean)) {
      try { await base44.functions.invoke('syncLeadContactToQuotes', { lead_id: lead.id }); }
      catch (syncErr) { console.warn('syncLeadContactToQuotes failed:', syncErr?.message || syncErr); toast.error('Saved, but the linked quotes did not update. Change it again to retry.'); }
      ['customerQuotes', 'quote', 'quotes'].forEach(key => queryClient.invalidateQueries({ queryKey: [key] }));
    }
    if ('assigned_to_email' in clean) {
      const newAssignee = (clean.assigned_to_email || '').trim().toLowerCase();
      if (newAssignee && newAssignee !== prevAssignee) {
        try { await base44.functions.invoke('notifyLeadReassigned', { lead_id: lead.id, assigned_to_email: clean.assigned_to_email, assigned_to_name: clean.assigned_to_name, assigned_by_email: currentUser?.email || '' }); }
        catch (e) { console.warn('notifyLeadReassigned failed:', e?.message || e); }
      }
      if (newAssignee !== prevAssignee) {
        try {
          await base44.functions.invoke('logLeadAssignmentChange', { lead_id: lead.id, old_rep_email: lead.assigned_to_email || '', new_rep_email: clean.assigned_to_email || '', source: 'Manual edit' });
          queryClient.invalidateQueries({ queryKey: ['leadAssignmentLog', lead.id] });
        } catch (e) { console.warn('logLeadAssignmentChange failed:', e?.message || e); }
      }
    }
    return true;
  };

  const handleSaveEdit = async () => {
    if (!editForm) return;
    if (!editForm.customer_name?.trim()) {
      toast.error('Customer name is required');
      return;
    }
    setSavingEdit(true);
    try {
      const repUser = allUsers.find(u => u.email === editForm.assigned_to_email);
      const payload = canAssignRep
        ? {
            ...editForm,
            email: (editForm.email || '').trim().toLowerCase(),
            assigned_to_name: repUser?.full_name || repUser?.email || '',
          }
        : {
            ...withoutLeadAssignment(editForm),
            email: (editForm.email || '').trim().toLowerCase(),
          };
      await base44.entities.Lead.update(lead.id, payload);
      onLeadUpdate();
      toast.success('Lead info updated');

      // Keep the linked quotes' customer details in step with the lead, so the quote,
      // its contract and every other quote-generated document show the updated name.
      const contactChanged = ['customer_name', 'phone', 'email', 'address', 'city', 'postal_code']
        .some(f => (editForm[f] || '') !== (lead[f] || ''));
      if (contactChanged) {
        try {
          await base44.functions.invoke('syncLeadContactToQuotes', { lead_id: lead.id });
        } catch (syncErr) {
          console.warn('syncLeadContactToQuotes failed:', syncErr?.message || syncErr);
          toast.error('Lead saved, but the linked quote did not update — save again to retry');
        }
        // Drop the cached quote copies so the new name shows up right away instead of
        // waiting out the 3-minute freshness window.
        ['customerQuotes', 'quote', 'quotes'].forEach(key =>
          queryClient.invalidateQueries({ queryKey: [key] })
        );
      }

      // If the assigned rep changed to a different person, notify the new rep.
      const prevAssignee = (lead.assigned_to_email || '').trim().toLowerCase();
      const newAssignee = (editForm.assigned_to_email || '').trim().toLowerCase();
      if (newAssignee && newAssignee !== prevAssignee) {
        try {
          await base44.functions.invoke('notifyLeadReassigned', {
            lead_id: lead.id,
            assigned_to_email: editForm.assigned_to_email,
            assigned_to_name: repUser?.full_name || repUser?.email || '',
            assigned_by_email: currentUser?.email || '',
          });
        } catch (notifyErr) {
          console.warn('notifyLeadReassigned failed:', notifyErr?.message || notifyErr);
        }
      }

      // Record the ownership change for accountability — writes the assignment
      // history entry and alerts admins, data admins and sales managers.
      if (canAssignRep && newAssignee !== prevAssignee) {
        try {
          await base44.functions.invoke('logLeadAssignmentChange', {
            lead_id: lead.id,
            old_rep_email: lead.assigned_to_email || '',
            new_rep_email: editForm.assigned_to_email || '',
            source: 'Manual edit',
          });
          queryClient.invalidateQueries({ queryKey: ['leadAssignmentLog', lead.id] });
        } catch (logErr) {
          console.warn('logLeadAssignmentChange failed:', logErr?.message || logErr);
        }
      }
    } catch (err) {
      toast.error('Could not update lead: ' + (err?.message || err));
    } finally {
      setSavingEdit(false);
    }
  };

  // Fetch activities for THIS lead only. Duplicate/parent-child links are kept for
  // project grouping, but a lead's notes stay its own — a note logged on a child
  // duplicate must never appear on the original lead (or vice versa).
  const { data: activities = [], isLoading: loadingActivities } = useQuery({
    queryKey: ['leadActivities', lead?.id],
    queryFn: async () => {
      // Use the getLeadActivities backend function so the assigned consultant
      // sees the full note/comment history (authored by anyone), not just their
      // own activities. RLS on LeadActivity would otherwise hide other people's
      // notes; the function verifies the caller is assigned to the lead before
      // returning the complete history.
      const res = await base44.functions.invoke('getLeadActivities', { lead_ids: [lead.id] });
      return res?.data?.items || res?.items || [];
    },
    enabled: !!lead?.id && open,
  });

  // Fetch linked customer — try by customer_id first, then by lead_id
  const { data: linkedCustomers = [], isLoading: loadingCustomer } = useQuery({
    queryKey: ['leadCustomer', lead?.id, lead?.customer_id],
    queryFn: async () => {
      if (lead.customer_id) {
        const r = await base44.entities.Customer.filter({ id: lead.customer_id });
        return r;
      }
      return base44.entities.Customer.filter({ lead_id: lead.id });
    },
    enabled: !!lead?.id && open,
  });

  const linkedCustomer = linkedCustomers[0] || null;

  // Find child leads for this lead (when opened as a parent)
  const childLeads = allLeads.filter(l => l.parent_lead_id === lead?.id);
  const childLeadIds = childLeads.map(l => l.id);
  const isParentLead = childLeads.length > 0;

  // Fetch quotes for linked customer + quotes for all child leads by lead_id
  const { data: customerQuotes = [] } = useQuery({
    queryKey: ['customerQuotes', linkedCustomer?.id, childLeadIds.join(',')],
    queryFn: async () => {
      // One read for all child leads' quotes instead of one read per child lead.
      const results = await Promise.all([
        base44.entities.Quote.filter({ customer_id: linkedCustomer.id }, '-created_date', 50),
        childLeadIds.length > 0
          ? base44.entities.Quote.filter({ lead_id: { $in: childLeadIds } }, '-created_date', 100)
          : Promise.resolve([]),
      ]);
      // Deduplicate by quote id
      const seen = new Set();
      return results.flat().filter(q => { if (seen.has(q.id)) return false; seen.add(q.id); return true; })
        .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: !!linkedCustomer?.id,
  });

  // Milestones + next action for the workflow strip, derived from the lead,
  // its activity history and its linked quotes.
  const workflow = useMemo(
    () => deriveLeadWorkflow(lead, activities, customerQuotes),
    [lead, activities, customerQuotes]
  );

  // Fetch email logs for all customer quotes
  const quoteIds = customerQuotes.map(q => q.id);
  const { data: allEmailLogs = [] } = useQuery({
    queryKey: ['leadEmailLogs', quoteIds.join(',')],
    queryFn: async () => {
      if (!quoteIds.length) return [];
      // One read for every quote's email log instead of one read per quote.
      const logs = await base44.entities.EmailLog.filter({ quote_id: { $in: quoteIds } }, '-created_date', 200);
      return logs.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: quoteIds.length > 0 && open,
  });

  const logActivity = async (activityData) => {
    await base44.entities.LeadActivity.create({
      ...activityData,
      lead_id: lead.id,
      actor_email: currentUser?.email || '',
      actor_name: currentUser?.full_name || '',
    });
    if (activityData.type === 'phone_call' && await markCallPreQualified(lead)) {
      onLeadUpdate();
    }
    queryClient.invalidateQueries({ queryKey: ['leadActivities', lead.id] });
  };

  const handleStatusChange = async (newStatus) => {
    const oldStatus = lead.status;
    // Lost and No Opportunity both require a reason code — defer the update
    // until the reason is captured via the dedicated dialog.
    if (requiresClosingReason(newStatus) && oldStatus !== newStatus) {
      setPendingStatusChange({ oldStatus, newStatus });
      setShowClosingReasonPrompt(true);
      return;
    }
    await base44.entities.Lead.update(lead.id, { status: newStatus });
    await logActivity({
      type: 'status_change',
      title: `Status changed: ${oldStatus} → ${newStatus}`,
      old_status: oldStatus,
      new_status: newStatus,
    });
    onLeadUpdate();
    toast.success(`Status updated to ${newStatus}`);
  };

  const confirmClosingReasonStatus = async ({ closing_reason_category, closing_reason_notes, ...checkBack }) => {
    if (!pendingStatusChange) return;
    const { oldStatus, newStatus } = pendingStatusChange;
    await base44.entities.Lead.update(lead.id, {
      status: newStatus,
      closing_reason_category,
      closing_reason_notes,
      closing_reason_updated_at: new Date().toISOString(),
      ...checkBack, // On Hold / Pending: when to check back, or "not sure"
    });
    const when = checkBack.hold_check_back_date ? `, check back ${checkBack.hold_check_back_date}` : checkBack.hold_check_back_unsure ? ', check-back date not sure' : '';
    await logActivity({
      type: 'status_change',
      title: `Status changed: ${oldStatus} → ${newStatus} (${closing_reason_category}${when})`,
      old_status: oldStatus,
      new_status: newStatus,
    });
    onLeadUpdate();
    setShowClosingReasonPrompt(false);
    setPendingStatusChange(null);
    toast.success(`Marked ${newStatus} — ${closing_reason_category}`);
  };

  const handleClosingReasonSave = async (field, value) => {
    // The reason is often recorded days after the lead was closed, so stamp when
    // it was actually saved rather than relying on the status-change date.
    await base44.entities.Lead.update(lead.id, { [field]: value, closing_reason_updated_at: new Date().toISOString() });
    onLeadUpdate();
  };

  const handleCopyDiscussion = () => {
    const conversation = lead.conversation || [];
    const notes = lead.notes ? `Notes:\n${lead.notes}\n\n` : '';
    const convoText = conversation.map(m => {
      const date = m.timestamp ? format(new Date(m.timestamp), 'MMM d, yyyy h:mm a') : '';
      return `[${m.sender_role === 'sales_rep' ? 'Rep' : 'Client'} - ${m.sender}${date ? ' · ' + date : ''}]\n${m.content}`;
    }).join('\n\n');
    navigator.clipboard.writeText(notes + convoText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success('Discussion copied to clipboard');
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim()) return;
    setSendingMessage(true);
    const existing = lead.conversation || [];
    const entry = {
      sender: currentUser?.full_name || currentUser?.email || 'Rep',
      sender_role: 'sales_rep',
      content: newMessage.trim(),
      timestamp: new Date().toISOString(),
    };
    await base44.entities.Lead.update(lead.id, { conversation: [...existing, entry] });
    onLeadUpdate();
    setNewMessage('');
    setSendingMessage(false);
    toast.success('Message added');
  };

  // Pre-qualifying date is recorded before the site visit is booked.
  const handlePreQualifyingDateChange = async (date) => {
    await base44.entities.Lead.update(lead.id, { pre_qualifying_date: date || null });
    onLeadUpdate();
    toast.success(date ? 'Pre-qualifying date saved' : 'Pre-qualifying date cleared');
  };

  const handleSiteVisitDateChange = async (date) => {
    const updates = { site_visit_date: date || null };
    if (!date) {
      updates.site_visit_start_time = null;
      updates.site_visit_end_time = null;
      updates.site_visit_time_window = null;
    }
    const previousVisit = lead.site_visit_date;
    await base44.entities.Lead.update(lead.id, updates);
    // New UI: keep a record of every visit date in the lead's Activity
    if (await logSiteVisitChange({ leadId: lead.id, previous: previousVisit, next: date, user: currentUser })) {
      queryClient.invalidateQueries({ queryKey: ['leadActivities', lead.id] });
    }
    onLeadUpdate();
    if (date) {
      setShowSiteVisitTimePrompt(true);
      toast.success(`Site visit scheduled for ${date}.`);
    }
  };

  // Quotes are created on demand now: the rep reviews the lead here and clicks
  // Create Quote, which builds the quote from this lead's details and opens it.
  const handleCreateQuote = async () => {
    if (creatingQuote) return;
    setCreatingQuote(true);
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
      const data = res?.data || {};
      if (data.error) {
        toast.error(data.error);
        return;
      }
      const quoteId = data.quote_id || data.quoteId;
      if (!quoteId) {
        toast.error('Quote could not be created');
        return;
      }
      onLeadUpdate?.();
      onClose?.();
      navigate(`/quote/${quoteId}`);
    } catch (err) {
      toast.error('Could not create quote: ' + (err?.message || err));
    } finally {
      setCreatingQuote(false);
    }
  };

  const handleJobAccessSave = async (field, value) => {
    // Avoid noisy saves unless the value actually changed
    if ((lead[field] || '') === (value || '')) return;
    try {
      await base44.entities.Lead.update(lead.id, { [field]: value || null });
      onLeadUpdate();
      toast.success('Job access info updated');
    } catch (err) {
      toast.error('Could not update: ' + (err?.message || err));
    }
  };

  const handleNotifySiteVisit = async () => {
    if (!lead.site_visit_date || !lead.assigned_to_email) return;
    setNotifyingRep(true);
    try {
      const visitDisplay = format(new Date(lead.site_visit_date), 'EEEE, MMMM d, yyyy');
      const windowDisplay = lead.site_visit_time_window
        ? ` (${formatSiteVisitWindow(lead.site_visit_time_window, lead.site_visit_start_time, lead.site_visit_end_time)})`
        : '';
      const senderName = currentUser?.full_name || currentUser?.email || 'Tri Coast OS';
      const subject = `Site visit scheduled for ${lead.customer_name} — ${visitDisplay}`;
      const body = `<div style="font-family:Inter,Arial,sans-serif;color:#0f172a;max-width:600px;margin:0 auto">
  <p style="font-size:14px">Hi ${lead.assigned_to_name || ''},</p>
  <p style="font-size:14px">${senderName} has scheduled a site visit for your lead <strong>${lead.customer_name}</strong>:</p>
  <table style="border-collapse:collapse;font-size:14px;margin:12px 0">
    <tr><td style="padding:4px 16px 4px 0;color:#64748b">Date</td><td style="padding:4px 0"><strong>${visitDisplay}</strong></td></tr>
    ${windowDisplay ? `<tr><td style="padding:4px 16px 4px 0;color:#64748b">Window</td><td style="padding:4px 0"><strong>${windowDisplay.slice(2, -1)}</strong></td></tr>` : ''}
    ${lead.address ? `<tr><td style="padding:4px 16px 4px 0;color:#64748b">Address</td><td style="padding:4px 0">${lead.address}</td></tr>` : ''}
    ${lead.phone ? `<tr><td style="padding:4px 16px 4px 0;color:#64748b">Contact</td><td style="padding:4px 0">${lead.phone}${lead.email ? ' · ' + lead.email : ''}</td></tr>` : ''}
  </table>
  <p style="font-size:14px">Please reach out to the customer to confirm and prepare accordingly.</p>
  <p style="font-size:12px;color:#94a3b8;margin-top:24px">— ${senderName} via Tri Coast OS</p>
</div>`;
      const result = await base44.functions.invoke('sendEmail', {
        to: [lead.assigned_to_email],
        subject,
        body,
        from_name: senderName,
        sent_by_email: currentUser?.email || 'system',
        cc: currentUser?.email ? [currentUser.email] : [],
      });
      if (result?.data?.error) {
        toast.error('Failed to notify rep: ' + result.data.error);
        return;
      }
      await logActivity({
        type: 'follow_up',
        title: `Site visit notification sent to ${lead.assigned_to_name || lead.assigned_to_email}: ${visitDisplay}${windowDisplay}`,
        notes: `Assigned rep ${lead.assigned_to_name || lead.assigned_to_email} notified that a site visit was scheduled.`,
        follow_up_date: lead.site_visit_date,
      });
      toast.success(`Rep notified about the site visit on ${visitDisplay}`);
    } catch (err) {
      const msg = err?.message || String(err);
      toast.error('Could not notify rep: ' + msg);
    } finally {
      setNotifyingRep(false);
    }
  };

  // New UI: send the customer an email from the Activity bar. Same sender and the same
  // automatic log entry (subject as title, full message as the note) as the Send Email tab.
  const sendCustomerEmail = async ({ subject, body }) => {
    if (!lead.email) { toast.error('This lead has no email address.'); return false; }
    try {
      const result = await base44.functions.invoke('sendEmail', {
        to: [lead.email],
        subject,
        body,
        from_name: currentUser?.full_name || currentUser?.email || 'Tri Coast OS',
        sent_by_email: currentUser?.email || 'system',
        cc: currentUser?.email ? [currentUser.email] : [],
      });
      if (result?.data?.error) { toast.error('Failed to send email: ' + result.data.error); return false; }
      await base44.entities.LeadActivity.create({
        type: 'email',
        title: `Email sent to Customer (${lead.email}): ${subject}`,
        notes: body,
        lead_id: lead.id,
        actor_email: currentUser?.email || '',
        actor_name: currentUser?.full_name || '',
      });
      toast.success(`Email sent to ${lead.email}`);
      return true;
    } catch (err) {
      toast.error('Failed to send email: ' + (err?.message || err));
      return false;
    }
  };

  // New UI: a team note can also go to the assigned consultant as a real email.
  // The note itself is the record, so this does not add a second Activity entry.
  const emailConsultant = async ({ subject, body }) => {
    if (!lead.assigned_to_email) return false;
    try {
      const result = await base44.functions.invoke('sendEmail', {
        to: [lead.assigned_to_email],
        subject,
        body,
        from_name: currentUser?.full_name || currentUser?.email || 'Tri Coast OS',
        sent_by_email: currentUser?.email || 'system',
        cc: currentUser?.email ? [currentUser.email] : [],
      });
      if (result?.data?.error) { toast.error('The note was saved, but the email to the consultant failed: ' + result.data.error); return false; }
      return true;
    } catch (err) {
      toast.error('The note was saved, but the email to the consultant failed: ' + (err?.message || err));
      return false;
    }
  };

  const handleSendEmail = async () => {
    const toEmail = emailRecipient === 'rep' ? lead.assigned_to_email : lead.email;
    if (!toEmail || !emailForm.subject) return;
    setSendingEmail(true);
    try {
      const result = await base44.functions.invoke('sendEmail', {
        to: [toEmail],
        subject: emailForm.subject,
        body: emailForm.body,
        from_name: currentUser?.full_name || currentUser?.email || 'Tri Coast OS',
        sent_by_email: currentUser?.email || 'system',
        cc: currentUser?.email ? [currentUser.email] : [],
      });
      if (result?.data?.error) {
        const errMsg = result.data.error || 'Failed to send email';
        if (errMsg.toLowerCase().includes('connection') || errMsg.toLowerCase().includes('connector') || errMsg.toLowerCase().includes('outlook')) {
          toast.error('Outlook not connected. Please connect your Outlook account in your Profile settings first.');
        } else {
          toast.error('Failed to send email: ' + errMsg);
        }
        return;
      }
      const recipientLabel = emailRecipient === 'rep'
        ? `Assigned rep (${lead.assigned_to_name || toEmail})`
        : `Customer (${toEmail})`;
      await logActivity({
        type: 'email',
        title: `Email sent to ${recipientLabel}: ${emailForm.subject}`,
        notes: emailForm.body,
      });
      setEmailForm(EMPTY_EMAIL);
      toast.success(`✓ Email sent to ${toEmail}`);
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.toLowerCase().includes('connection') || msg.toLowerCase().includes('connector') || msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('outlook')) {
        toast.error('Outlook not connected. Please connect your Outlook account in your Profile settings first.');
      } else {
        toast.error('Failed to send email: ' + msg);
      }
    } finally {
      setSendingEmail(false);
    }
  };

  if (!lead) return null;

  const handlePrivateChange = async (checked) => {
    try {
      await base44.entities.Lead.update(lead.id, { is_private: checked });
      onLeadUpdate();
      toast.success(checked ? 'Lead marked private — new quotes will use the TriCoast contract.' : 'Lead no longer private.');
    } catch (err) {
      toast.error('Could not update lead: ' + (err?.message || err));
    }
  };

  // The workflow strip's call to action routes straight to the matching action.
  const handleWorkflowAction = (kind) => {
    if (kind === 'book') setQuickAddOpen(true);
    else if (kind === 'quote') handleCreateQuote();
    else if (kind === 'engagement') setActiveTab('engagement');
    else if (kind === 'emails') { setInlineQuote(null); setActiveTab('overview'); }
    else if (kind === 'email') { setInlineQuote(null); setActiveTab('overview'); setActivityAction({ key: 'email', at: Date.now() }); }
    else if (kind === 'overview') {
      // New UI: "See the quote(s)". One unsent quote: open it. Several: go to the list and point at it.
      const unsent = customerQuotes.filter(q => q.status === 'New' || q.status === 'Pending');
      setActiveTab('overview');
      if (unsent.length === 1) { setInlineQuote(unsent[0]); return; }
      setInlineQuote(null);
      setTimeout(() => {
        const el = document.getElementById('lead-quotes-list');
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('lead-quotes-flash');
        setTimeout(() => el.classList.remove('lead-quotes-flash'), 1600);
      }, 60);
    }
    else setActiveTab('overview');
  };

  // Print the same lead report the desktop Print button produces.
  const handlePrintReport = () => printLeadReport({
    lead,
    linkedCustomer,
    customerQuotes,
    activities,
    emailLogs: allEmailLogs,
  });

  const initials = (lead.customer_name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase();

  const hasSoldJob = customerQuotes.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
  const createdLabel = lead.date_lead_captured
    ? format(new Date(`${String(lead.date_lead_captured).slice(0, 10)}T00:00:00`), 'MMM d, yyyy')
    : lead.created_date ? format(new Date(lead.created_date), 'MMM d, yyyy') : '';
  const creatorName = creatorNameFromUser(allUsers, lead);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      {/* Adaptive scrolling: the whole panel scrolls on short laptop screens so nothing
          is cut off, while on taller screens the header + tabs stay pinned and only the
          tab content scrolls. */}
      <DialogContent onEscapeKeyDown={(e) => { const el = document.activeElement; if (el && el.closest("[data-inline-edit]") && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) e.preventDefault(); }} className="w-full sm:w-[95vw] max-w-[1520px] h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[92dvh] flex flex-col gap-0 p-0 overflow-y-auto overscroll-contain rounded-none sm:rounded-lg [@media(min-height:900px)]:overflow-hidden">
        {/* Header — compact identity, status, assignment and primary actions */}
        <div className="shrink-0 border-b [padding-top:env(safe-area-inset-top)] sm:[padding-top:0]">
          <div className="px-4 pb-4 pt-5 sm:px-6 sm:pt-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3 pr-8 sm:pr-0">
                <div className="hidden w-9 h-9 rounded-xl bg-primary/10 text-primary items-center justify-center text-sm font-bold shrink-0 sm:flex">
                  {initials}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="min-w-0 break-words text-base font-bold leading-tight sm:text-lg">{lead.customer_name}</h2>
                    {lead.booking_id && (
                      <span className="text-[11px] font-mono font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded">#{lead.booking_id}</span>
                    )}
                    <Select value={lead.status} onValueChange={handleStatusChange}>
                      <SelectTrigger className={`h-8 w-auto gap-1 rounded-full border-0 px-2.5 text-xs font-semibold sm:h-6 sm:text-[11px] ${STATUS_COLORS[lead.status] || 'bg-muted text-muted-foreground'}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_STATUSES.map(s => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          data-testid="lead-private-tag"
                          title="Private or Home Depot job: click to change"
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${lead.is_private ? 'bg-amber-100 text-amber-800' : 'border border-dashed border-border text-muted-foreground hover:text-foreground'}`}
                        >
                          {lead.is_private ? 'Private' : 'Not private'}
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-72 space-y-2 text-xs">
                        <p className="text-sm font-semibold text-foreground">Private lead</p>
                        <p className="text-muted-foreground">A private lead is a Tri Coast job, not a Home Depot one. It decides which contract the customer signs on new quotes.</p>
                        <label className="flex cursor-pointer items-center gap-2 pt-1">
                          <Switch checked={!!lead.is_private} onCheckedChange={handlePrivateChange} />
                          <span className="font-medium text-foreground">{lead.is_private ? 'Private: Tri Coast contract' : 'Not private'}</span>
                        </label>
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {/* New UI: contact details and address are in the Customer card on the overview */}
                    {lead.assigned_to_name || lead.assigned_to_email ? (
                      <span className="flex max-w-full items-center gap-1.5 text-xs font-medium text-secondary bg-secondary/10 dark:text-foreground dark:bg-muted px-2 py-0.5 rounded-full">
                        <UserCheck className="w-3 h-3 shrink-0" /> <span className="min-w-0 break-words">{formatPersonName(lead.assigned_to_name) || lead.assigned_to_email}</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <UserCheck className="w-3 h-3" /> Unassigned
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setQuickAddOpen(true)}
                  title="Schedule a follow-up, appointment, virtual meeting or event for this lead"
                  className="h-11 flex-1 gap-1.5 text-xs font-semibold sm:h-8 sm:flex-none"
                >
                  <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">Schedule</span>
                  <span className="hidden sm:inline">Schedule</span>
                </Button>
                {currentUser && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button size="sm" variant="outline" title="Have the AI phone this lead now, or add it to the call queue" className="inline-flex h-8 gap-1.5 text-xs font-semibold" data-testid="lead-ai-call">
                        <PhoneCall className="w-3.5 h-3.5 shrink-0" /> AI call
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-auto text-xs">
                      <p className="text-sm font-semibold text-foreground">AI qualification call</p>
                      <p className="max-w-[16rem] text-muted-foreground">The AI phones the customer, asks the qualifying questions and can book the site visit.</p>
                      <AICallActions lead={lead} showQueue={currentUser?.role !== 'user'} />
                      <div className="mt-3 border-t pt-2"><AICallHistorySummary lead={lead} allLeads={allLeads} /></div>
                    </PopoverContent>
                  </Popover>
                )}
                {customerQuotes.length === 0 && (
                <Button
                  size="sm"
                  onClick={handleCreateQuote}
                  disabled={creatingQuote}
                  title="Create a quote pre-filled with this lead's details"
                  className="h-11 flex-1 gap-1.5 text-xs font-semibold sm:h-8 sm:flex-none"
                >
                  {creatingQuote
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <FilePlus2 className="w-3.5 h-3.5" />}
                  <span className="sm:hidden">Quote</span>
                  <span className="hidden sm:inline">Create Quote</span>
                </Button>
                )}
                <div className="hidden sm:block">
                  <LeadPrintReport
                    lead={lead}
                    linkedCustomer={linkedCustomer}
                    customerQuotes={customerQuotes}
                    activities={activities}
                    emailLogs={allEmailLogs}
                  />
                </div>
                {/* Secondary actions collapse into a menu on phones */}
                <div className="sm:hidden">
                  <LeadMoreMenu onSelect={setActiveTab} onPrint={handlePrintReport} />
                </div>
              </div>
            </div>
          </div>

          {/* Combined workflow strip — milestones plus the next useful action */}
          <LeadWorkflowStrip
            workflow={workflow}
            onAction={handleWorkflowAction}
            stepsOpen={sectionOpen === 'dates' && activeTab === 'overview'}
            onStep={() => { setActiveTab('overview'); setSectionOpen((v) => (v === 'dates' ? null : 'dates')); }}
          />
        </div>

        {/* Tabs */}
        <div className="flex w-full min-w-0 max-w-full shrink-0 overflow-x-auto border-b px-2 sm:px-6">
          {[
            { key: 'overview', label: 'Lead Overview', icon: <FileText className="w-3.5 h-3.5" /> },
            { key: 'edit', label: 'Edit Info', icon: <Pencil className="w-3.5 h-3.5" />, hidden: true },
            { key: 'ai_calls', label: 'AI Calls', icon: <PhoneCall className="w-3.5 h-3.5" /> }, // the full call record (recording, transcript, answers); the header "AI call" button has the short summary
            { key: 'email', label: 'Send Email', icon: <Mail className="w-3.5 h-3.5" />, hidden: true },
            { key: 'files', label: 'Files', icon: <Paperclip className="w-3.5 h-3.5" />, badge: (lead.project_photos || []).length + (lead.email_attachments || []).length + (lead.lead_documents || []).length },
            { key: 'emails', label: 'Email Thread', icon: <Inbox className="w-3.5 h-3.5" />, badge: allEmailLogs.length, hidden: true }, // New UI: each quote card shows its own emails
            { key: 'engagement', label: 'Quote Engagement', icon: <Eye className="w-3.5 h-3.5" />, badge: customerQuotes.filter(q => ['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status)).length },
            { key: 'discussion', label: 'Discussion', icon: <MessageSquare className="w-3.5 h-3.5" />, badge: (lead.conversation || []).length, hidden: true },
          ].filter(tab => !tab.hidden).map(tab => (
            <button
              key={tab.key}
              onClick={() => { setInlineQuote(null); setActiveTab(tab.key); }}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors sm:min-h-0 sm:px-3.5 sm:py-2 ${
                activeTab === tab.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.icon} {tab.label}
              {tab.badge > 0 && (
                <span className="ml-0.5 bg-primary text-primary-foreground text-[10px] font-bold rounded-full px-1.5 py-0.5 leading-none">{tab.badge}</span>
              )}
            </button>
          ))}
        </div>

        {/* Compact quote panel — a quote opened from this lead stays inside the lead */}
        {inlineQuote && (
          <div className="min-h-0 flex-1 px-4 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-5 sm:pt-4 sm:pb-5 [@media(min-height:900px)]:overflow-y-auto [@media(min-height:900px)]:overscroll-contain">
            <LeadQuotePanel
              quote={inlineQuote}
              lead={lead}
              onBack={() => setInlineQuote(null)}
            />
          </div>
        )}

        {/* Tab Content */}
        <div className={`min-h-0 flex-1 px-4 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-5 sm:pt-4 sm:pb-5 [@media(min-height:900px)]:overflow-y-auto [@media(min-height:900px)]:overscroll-contain ${inlineQuote ? 'hidden' : ''}`}>

          {/* Lead Overview */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-4">
              {/* New UI: one column. The customer first, then the quotes, then everything else. */}
              {/* The dates open here when a step in the bar above is clicked */}
              {sectionOpen === 'dates' && (
                <div className="min-w-0" data-testid="lead-dates-panel">
                  <LeadOverviewSidebar
                    only="dates"
                    lead={lead}
                    hasSoldJob={hasSoldJob}
                    onSaveAccess={handleJobAccessSave}
                    onPreQualifyingChange={handlePreQualifyingDateChange}
                    onSiteVisitChange={handleSiteVisitDateChange}
                    onEditWindow={() => setShowSiteVisitTimePrompt(true)}
                    onNotifyRep={handleNotifySiteVisit}
                    notifyingRep={notifyingRep}
                    canNotifyRep={currentUser?.role !== 'user'}
                    onPrivateChange={handlePrivateChange}
                  />
                </div>
              )}
              <LeadCustomerCard
                lead={lead}
                createdLabel={createdLabel}
                onSave={saveLeadFields}
                leadTypes={LEAD_TYPES}
                renovationTypesFor={renovationTypesForLeadType}
                reps={allUsers.filter(u => u.role !== 'subcontractor')}
                canAssignRep={canAssignRep}
                accessOpen={sectionOpen === 'access'}
                onToggleAccess={hasSoldJob ? undefined : () => setSectionOpen((v) => (v === 'access' ? null : 'access'))}
              />
              {/* Access details: shown in full once a job is sold; before that, behind the link in the card */}
              {(hasSoldJob || sectionOpen === 'access') && (
                <div className="min-w-0" data-testid="lead-access-panel">
                  <LeadOverviewSidebar
                    only="access"
                    lead={lead}
                    hasSoldJob={hasSoldJob}
                    onSaveAccess={handleJobAccessSave}
                    onPreQualifyingChange={handlePreQualifyingDateChange}
                    onSiteVisitChange={handleSiteVisitDateChange}
                    onEditWindow={() => setShowSiteVisitTimePrompt(true)}
                    onNotifyRep={handleNotifySiteVisit}
                    notifyingRep={notifyingRep}
                    canNotifyRep={currentUser?.role !== 'user'}
                    onPrivateChange={handlePrivateChange}
                  />
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-4">
              {/* Quotes and jobs first: where this customer stands (new UI) */}
              {/* New UI: record activity above the quotes; the history is under them */}
              <div>
                <LeadActivityPanel
                  part="bar"
                  lead={lead}
                  currentUser={currentUser}
                  activities={activities}
                  onLogged={() => queryClient.invalidateQueries({ queryKey: ['leadActivities', lead?.id] })}
                  onSendEmail={sendCustomerEmail}
                  onEmailConsultant={emailConsultant}
                  openAction={activityAction}
                  onReachedCustomer={onLeadUpdate}
                />
              </div>
              <div className="sm:order-1 scroll-mt-4 rounded-lg" id="lead-quotes-list">
                <LeadProjectSummary emailLogs={allEmailLogs} currentUser={currentUser} lead={lead} linkedCustomer={linkedCustomer} customerQuotes={customerQuotes} childLeads={childLeads} isParentLead={isParentLead} onClose={onClose} onOpenQuote={setInlineQuote} />
              </div>

              {/* Activity is always on the page, under the quotes (new UI) */}
              <div className="sm:order-2 space-y-3" data-testid="lead-activity">
                <LeadActivityPanel
                  part="list"
                  lead={lead}
                  currentUser={currentUser}
                  activities={activities}
                  onLogged={() => queryClient.invalidateQueries({ queryKey: ['leadActivities', lead?.id] })}
                  onSendEmail={sendCustomerEmail}
                  onEmailConsultant={emailConsultant}
                  openAction={activityAction}
                  onReachedCustomer={onLeadUpdate}
                />
              </div>

              {/* Facebook / Instagram form answers — part of how the lead was qualified */}
              <MetaLeadAnswers lead={lead} className="sm:order-5" />

              {/* Win / Loss Reason — moved from header */}
              {(lead.status === 'Sold' || lead.status === 'Lost' || lead.status === 'No Opportunity') && (
                <div className={`rounded-lg border p-3 sm:order-3 ${lead.status === 'Sold' ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-400/30' : lead.status === 'No Opportunity' ? 'bg-slate-50 border-slate-200 dark:bg-slate-500/10 dark:border-slate-400/30' : 'bg-red-50 border-red-200 dark:bg-red-500/10 dark:border-red-400/30'}`}>
                  <p className={`text-xs font-semibold mb-2 ${lead.status === 'Sold' ? 'text-emerald-700 dark:text-emerald-300' : lead.status === 'No Opportunity' ? 'text-slate-600 dark:text-slate-300' : 'text-red-700 dark:text-red-300'}`}>
                    {lead.status === 'Sold' ? '🏆 Reason for Win' : lead.status === 'No Opportunity' ? '🚫 Reason — No Opportunity' : '📋 Reason for Loss'}
                  </p>
                  <div className="flex flex-col gap-2">
                    <Select
                      value={lead.closing_reason_category || ''}
                      onValueChange={v => handleClosingReasonSave('closing_reason_category', v)}
                    >
                      <SelectTrigger className="h-11 bg-background text-foreground text-base sm:h-8 sm:text-xs" data-testid="closing-reason-select">
                        <SelectValue placeholder="Select a reason..." />
                      </SelectTrigger>
                      <SelectContent>
                        {/* New UI: a reason saved earlier that is no longer in the list (e.g. "Project Cancelled",
                            written by quote cancellation) is still shown instead of a blank box. */}
                        {[...(lead.closing_reason_category && !closingReasonsFor(lead.status).includes(lead.closing_reason_category) ? [lead.closing_reason_category] : []), ...closingReasonsFor(lead.status)].map(r => (
                          <SelectItem key={r} value={r}>{r}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <textarea
                      defaultValue={lead.closing_reason_notes || ''}
                      onBlur={e => handleClosingReasonSave('closing_reason_notes', e.target.value)}
                      placeholder={lead.closing_reason_category === 'Other' ? 'Please specify the reason...' : 'Add notes (optional)...'}
                      rows={2}
                      className={`w-full text-base sm:text-xs rounded-md border px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring bg-background text-foreground ${lead.closing_reason_category === 'Other' && !lead.closing_reason_notes ? 'border-amber-400' : 'border-input'}`}
                    />
                    {lead.closing_reason_updated_at && (
                      <p className="text-[10px] text-muted-foreground">
                        Reason recorded {format(new Date(lead.closing_reason_updated_at), 'MMM d, yyyy h:mm a')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Project Photo Links — moved from header */}
              {lead.project_photo_urls?.length > 0 && (
                <div className="flex flex-wrap gap-2 sm:order-4">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Image className="w-3.5 h-3.5" /> Project Photos:
                  </span>
                  {lead.project_photo_urls.map((url, i) => (
                    <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline">
                      <ExternalLink className="w-3 h-3" /> Photo {i + 1}
                    </a>
                  ))}
                </div>
              )}

              </div>

              {canViewAssignmentHistory && <LeadAssignmentHistory lead={lead} />}
            </div>
          )}

          {/* Edit Lead Info */}
          {activeTab === 'edit' && editForm && (
            <div className="max-w-3xl space-y-4">
              {/* Sticky save bar — keeps Save reachable while scrolling the form */}
              <div className="sticky top-0 z-20 -mx-4 -mt-3 flex items-center justify-between gap-2 border-b bg-background/95 px-4 py-2.5 backdrop-blur sm:-mx-5 sm:px-5">
                <p className="text-xs text-muted-foreground">Editing lead info</p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setActiveTab('overview')} className="h-9">Cancel</Button>
                  <Button size="sm" onClick={handleSaveEdit} disabled={savingEdit || !editForm.customer_name?.trim()} className="h-9 gap-1.5">
                    {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <div className="sm:col-span-2">
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Customer Name *</Label>
                  <Input value={editForm.customer_name} onChange={e => setEditForm(p => ({ ...p, customer_name: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <Label className="text-xs text-muted-foreground">Assigned Rep</Label>
                    {canAssignRep && editForm.assigned_to_email && (
                      <button type="button" onClick={() => setEditForm(p => ({ ...p, assigned_to_email: '' }))} className="text-xs text-primary hover:underline">Clear</button>
                    )}
                  </div>
                  {canAssignRep ? (
                    <Select value={editForm.assigned_to_email || '__none__'} onValueChange={v => setEditForm(p => ({ ...p, assigned_to_email: v === '__none__' ? '' : v }))}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Unassigned</SelectItem>
                        {allUsers
                          .filter(u => u.role !== 'subcontractor')
                          .map(u => (
                            <SelectItem key={u.email} value={u.email}>
                              {formatPersonName(u.full_name) || u.email}{u.role && u.role !== 'user' ? ` (${u.role})` : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 h-9 px-3 rounded-md border border-input bg-muted/40 text-sm">
                        <UserCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="truncate">{assignedRepLabel}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">Only a manager or admin can change the assigned rep.</p>
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
                  <Input type="email" value={editForm.email} onChange={e => setEditForm(p => ({ ...p, email: e.target.value.toLowerCase() }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
                  <Input value={editForm.phone} onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Address</Label>
                  <Input value={editForm.address} onChange={e => setEditForm(p => ({ ...p, address: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">City</Label>
                  <Input value={editForm.city} onChange={e => setEditForm(p => ({ ...p, city: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Postal Code</Label>
                  <Input value={editForm.postal_code} onChange={e => setEditForm(p => ({ ...p, postal_code: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Region</Label>
                  <Input value={editForm.region} onChange={e => setEditForm(p => ({ ...p, region: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">District</Label>
                  <Input value={editForm.district} onChange={e => setEditForm(p => ({ ...p, district: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Store Number</Label>
                  <Input value={editForm.store_number} onChange={e => {
                    const v = e.target.value;
                    const match = storeCatalog.find(s => String(s.store_number).trim() === String(v).trim());
                    setEditForm(p => ({
                      ...p,
                      store_number: v,
                      store_name: match ? (match.store_name || '') : p.store_name,
                      district: match ? (match.district || '') : p.district,
                    }));
                  }} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Store Name</Label>
                  <Input value={editForm.store_name} onChange={e => setEditForm(p => ({ ...p, store_name: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Lead Type</Label>
                  <Select
                    value={editForm.lead_type || ''}
                    onValueChange={v => {
                      const renoOptions = renovationTypesForLeadType(v);
                      const currentReno = editForm.renovation_type;
                      setEditForm(p => ({
                        ...p,
                        lead_type: v,
                        renovation_type: renoOptions.includes(currentReno) ? currentReno : '',
                      }));
                    }}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select lead type..." /></SelectTrigger>
                    <SelectContent>
                      {LEAD_TYPES.map(t => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Renovation Type</Label>
                  <Select value={editForm.renovation_type || ''} onValueChange={v => setEditForm(p => ({ ...p, renovation_type: v }))}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select..." /></SelectTrigger>
                    <SelectContent>
                      {renovationTypesForLeadType(editForm.lead_type).map(r => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Service Name</Label>
                  <Input value={editForm.project_type} onChange={e => setEditForm(p => ({ ...p, project_type: e.target.value }))} placeholder="e.g. Supply & Install" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Booking ID No.</Label>
                  <Input value={editForm.booking_id} onChange={e => setEditForm(p => ({ ...p, booking_id: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Source</Label>
                  <Input value={editForm.source} onChange={e => setEditForm(p => ({ ...p, source: e.target.value }))} />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
                  <Textarea value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} rows={3} />
                </div>
              </div>
            </div>
          )}

          {/* AI Call History */}
          {activeTab === 'ai_calls' && (
            <AICallHistory lead={lead} allLeads={allLeads} open={open} />
          )}

          {/* Send Email */}
          {activeTab === 'email' && (
            <div className="space-y-4">
              {!lead.email && !lead.assigned_to_email ? (
                <div className="text-center py-6 sm:py-10 text-muted-foreground">
                  <Mail className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No email address on file for this lead or its assigned rep.</p>
                </div>
              ) : (
                <>
                  {/* Recipient toggle */}
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Recipient</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!lead.email}
                        onClick={() => setEmailRecipient('customer')}
                        className={`flex items-center gap-2 p-2.5 rounded-lg border-2 text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${emailRecipient === 'customer' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-muted-foreground'}`}
                      >
                        <User className="w-4 h-4" /> Customer
                      </button>
                      <button
                        type="button"
                        disabled={!lead.assigned_to_email}
                        onClick={() => setEmailRecipient('rep')}
                        className={`flex items-center gap-2 p-2.5 rounded-lg border-2 text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${emailRecipient === 'rep' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-muted-foreground'}`}
                      >
                        <UserCheck className="w-4 h-4" /> Assigned Rep
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">To</Label>
                    <Input
                      value={emailRecipient === 'rep' ? (lead.assigned_to_email || '') : (lead.email || '')}
                      readOnly
                      className="bg-muted/50"
                    />
                    {emailRecipient === 'rep' && lead.assigned_to_name && (
                      <p className="text-[10px] text-muted-foreground mt-1">{formatPersonName(lead.assigned_to_name)}</p>
                    )}
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Subject</Label>
                    <Input
                      value={emailForm.subject}
                      onChange={e => setEmailForm(p => ({ ...p, subject: e.target.value }))}
                      placeholder="Enter subject..."
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
                    <Textarea
                      value={emailForm.body}
                      onChange={e => setEmailForm(p => ({ ...p, body: e.target.value }))}
                      placeholder="Write your message..."
                      rows={6}
                    />
                  </div>
                  <Button
                    onClick={handleSendEmail}
                    disabled={sendingEmail || !emailForm.subject || (emailRecipient === 'customer' ? !lead.email : !lead.assigned_to_email)}
                    className="w-full gap-2"
                  >
                    {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {sendingEmail ? 'Sending...' : 'Send Email'}
                  </Button>
                </>
              )}
            </div>
          )}
          {/* Email Thread — same Email Communication panel as the Quote Builder */}
          {activeTab === 'emails' && (
            <LeadEmailThread customerQuotes={customerQuotes} />
          )}

          {/* Quote Engagement */}
          {activeTab === 'engagement' && (
            <div className="space-y-3">
              {customerQuotes.length === 0 ? (
                <div className="text-center py-6 sm:py-10 text-muted-foreground">
                  <Eye className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No quotes yet — engagement data appears once a quote is sent.</p>
                </div>
              ) : (
                customerQuotes.map(q => {
                  const isSent = ['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status);
                  const sentDate = q.last_sent_at || q.updated_date;
                  return (
                    <div key={q.id} className="border border-border rounded-lg p-3 space-y-2.5 bg-card">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          onClick={() => setInlineQuote(q)}
                          className="flex items-center gap-2 text-left hover:underline"
                        >
                          <span className="text-sm font-mono font-semibold text-primary">{q.quote_number}</span>
                          <span className="text-xs text-muted-foreground">{q.renovation_type}</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{formatCurrency(q.total)}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{q.status}</span>
                        </div>
                      </div>
                      {isSent && sentDate && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                          <Send className="w-3 h-3" /> Sent {format(new Date(sentDate), 'MMM d, yyyy h:mm a')}
                        </p>
                      )}
                      {isSent ? (
                        <QuoteEngagementWidget quoteId={q.id} quoteStatus={q.status} quoteSentDate={sentDate} />
                      ) : (
                        <p className="text-xs text-muted-foreground italic">Not yet sent — no engagement data.</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Discussion / Internal Comments */}
          {activeTab === 'discussion' && (
            <div className="space-y-4">
              {/* Header with copy button */}
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Internal discussion and notes for this lead.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCopyDiscussion}
                  className="gap-1.5 text-xs h-8"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied!' : 'Copy All'}
                </Button>
              </div>

              {/* Lead Notes */}
              {lead.notes && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-semibold text-amber-700">Lead Notes</p>
                    {lead.updated_date && (
                      <span className="text-[10px] text-amber-500">{format(new Date(lead.updated_date), 'MMM d, yyyy h:mm a')}</span>
                    )}
                  </div>
                  <p className="text-sm text-amber-900 whitespace-pre-wrap">{lead.notes}</p>
                </div>
              )}

              {/* Quote Notes from Quote Builder */}
              {customerQuotes.filter(q => q.notes || q.after_sold_notes).map(q => (
                <div key={q.id} className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50">
                  <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    {q.quote_number} · {q.renovation_type || 'Quote'} Notes
                  </p>
                  {q.notes && (
                    <div>
                      <p className="text-[10px] text-muted-foreground font-medium mb-0.5">Quote Notes</p>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap">{q.notes}</p>
                    </div>
                  )}
                  {q.after_sold_notes && (
                    <div>
                      <p className="text-[10px] text-muted-foreground font-medium mb-0.5">After Sold Notes</p>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap">{q.after_sold_notes}</p>
                    </div>
                  )}
                </div>
              ))}

              {/* Conversation messages */}
              <div className="space-y-3">
                {(lead.conversation || []).length === 0 && !lead.notes && customerQuotes.filter(q => q.notes || q.after_sold_notes).length === 0 ? (
                  <div className="text-center py-6 text-muted-foreground">
                    <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">No internal discussion yet.</p>
                  </div>
                ) : (
                  (lead.conversation || []).map((msg, i) => {
                    const isRep = msg.sender_role === 'sales_rep';
                    return (
                      <div key={i} className={`flex gap-3 ${isRep ? 'flex-row' : 'flex-row-reverse'}`}>
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isRep ? 'bg-primary/10 text-primary' : 'bg-slate-200 text-slate-600'}`}>
                          {(msg.sender || '?')[0].toUpperCase()}
                        </div>
                        <div className={`max-w-[75%] rounded-xl px-3 py-2 ${isRep ? 'bg-primary/10' : 'bg-muted'}`}>
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-xs font-semibold">{msg.sender}</span>
                            <span className="text-[10px] text-muted-foreground">
                              {msg.sender_role === 'sales_rep' ? 'Rep' : 'Client'}
                            </span>
                            {msg.timestamp && (
                              <span className="text-[10px] text-muted-foreground ml-auto">
                                {format(new Date(msg.timestamp), 'MMM d, h:mm a')}
                              </span>
                            )}
                          </div>
                          <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add new internal note */}
              <div className="border-t pt-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Add Internal Note</p>
                <Textarea
                  value={newMessage}
                  onChange={e => setNewMessage(e.target.value)}
                  placeholder="Write an internal note..."
                  rows={3}
                />
                <Button
                  size="sm"
                  onClick={handleSendMessage}
                  disabled={sendingMessage || !newMessage.trim()}
                  className="gap-2"
                >
                  {sendingMessage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Add Note
                </Button>
              </div>
            </div>
          )}

          {/* Files — photos, email attachments and documents in one place */}
          {activeTab === 'files' && (
            <LeadFilesTab lead={lead} customerQuotes={customerQuotes} onLeadUpdate={onLeadUpdate} />
          )}

        </div>
      </DialogContent>
      <ClosingReasonDialog
        open={showClosingReasonPrompt}
        lead={lead}
        status={pendingStatusChange?.newStatus || lead.status}
        onConfirm={confirmClosingReasonStatus}
        onClose={() => {
          setShowClosingReasonPrompt(false);
          setPendingStatusChange(null);
        }}
      />
      <QuickAddDialog
        open={quickAddOpen}
        lead={lead}
        currentUser={currentUser}
        date={lead?.site_visit_date ? String(lead.site_visit_date).slice(0, 10) : format(new Date(), 'yyyy-MM-dd')}
        onClose={() => setQuickAddOpen(false)}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['leadActivities'] });
          queryClient.invalidateQueries({ queryKey: ['masterCalendarEvents'] });
          onLeadUpdate && onLeadUpdate();
        }}
      />
      <SiteVisitTimeWindowDialog
        open={showSiteVisitTimePrompt}
        date={lead.site_visit_date}
        initialWindow={lead.site_visit_time_window}
        initialStart={lead.site_visit_start_time}
        initialEnd={lead.site_visit_end_time}
        onClose={() => setShowSiteVisitTimePrompt(false)}
        onConfirm={async ({ site_visit_time_window, site_visit_start_time, site_visit_end_time }) => {
          try {
            await base44.entities.Lead.update(lead.id, { site_visit_time_window, site_visit_start_time, site_visit_end_time });
            onLeadUpdate();
            toast.success('Site visit time window saved');
          } catch (err) {
            toast.error('Could not save time window: ' + (err?.message || err));
          }
          setShowSiteVisitTimePrompt(false);
        }}
      />
    </Dialog>
  );
}