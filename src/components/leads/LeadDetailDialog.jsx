// Lead detail dialog — full lead workspace (summary, activity, call history, quotes).
import React, { useState, useEffect } from 'react';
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
  Loader2, Send, PhoneCall, CalendarClock, Clock, ArrowRight, Pencil,
  User, FileText, ExternalLink, Image, Upload, Trash2, Paperclip, Download, ArrowUpRight, Hammer, Inbox, Copy, Check, KeyRound, Eye, FilePlus2
} from 'lucide-react';
import QuoteEngagementWidget from '@/components/quote/QuoteEngagementWidget';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { format, formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { useAllUsers } from '@/lib/useAllUsers';
import LeadProjectSummary from '@/components/leads/LeadProjectSummary';
import MetaLeadAnswers from '@/components/leads/MetaLeadAnswers';
import { metaLeadType } from '@/lib/metaLead';
import LeadActivityLog from '@/components/leads/LeadActivityLog';
import LeadOverviewActivityCard from '@/components/leads/LeadOverviewActivityCard';
import NoOpportunityReasonDialog from '@/components/leads/NoOpportunityReasonDialog';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import AICallActions from '@/components/leads/AICallActions';
import AICallHistory from '@/components/leads/AICallHistory';
import AICallHistorySummary from '@/components/leads/AICallHistorySummary';
import LeadPrintReport from '@/components/leads/LeadPrintReport';
import LeadEmailThread from '@/components/leads/LeadEmailThread';
import LeadAddressLink from '@/components/leads/LeadAddressLink';
import { LEAD_TYPES, renovationTypesForLeadType } from '@/lib/leadTypeMap';
import { canAssignLeads, withoutLeadAssignment } from '@/lib/leadAssignment';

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
  follow_up: 'Follow-up Scheduled',
  email: 'Email Sent',
  status_change: 'Status Changed',
  note: 'Note',
};

const EMPTY_ACTION = { type: 'phone_call', title: '', notes: '', follow_up_date: '' };
const EMPTY_EMAIL = { subject: '', body: '' };

export default function LeadDetailDialog({ lead, open, onClose, currentUser, onLeadUpdate, allLeads = [], initialTab = 'overview' }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [emailForm, setEmailForm] = useState(EMPTY_EMAIL);
  const [emailRecipient, setEmailRecipient] = useState('customer');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [selectedTransferAttachments, setSelectedTransferAttachments] = useState([]);
  const [transferring, setTransferring] = useState(false);
  const [copied, setCopied] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocContent, setNewDocContent] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);
  const [showNoOpportunityPrompt, setShowNoOpportunityPrompt] = useState(false);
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
  const assignedRepLabel = !editForm?.assigned_to_email
    ? 'Unassigned'
    : (allUsers.find(u => u.email === editForm.assigned_to_email)?.full_name || editForm.assigned_to_email);
  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 1000),
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (open) setActiveTab(initialTab || 'overview');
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
    } catch (err) {
      toast.error('Could not update lead: ' + (err?.message || err));
    } finally {
      setSavingEdit(false);
    }
  };

  // Fetch activities for this lead AND any child leads (parent-lead view) so the
  // admin/data_admin sees the full history across the whole project, not just the
  // main lead record. Cap raised so larger jobs aren't truncated at 100.
  const { data: activities = [], isLoading: loadingActivities } = useQuery({
    queryKey: ['leadActivities', lead?.id, (allLeads || []).map(l => l.id).join(',')],
    queryFn: async () => {
      const childIds = (allLeads || [])
        .filter(l => l.parent_lead_id === lead.id)
        .map(l => l.id);
      const leadIds = [lead.id, ...childIds];
      // Use the getLeadActivities backend function so the assigned consultant
      // sees the full note/comment history (authored by anyone), not just their
      // own activities. RLS on LeadActivity would otherwise hide other people's
      // notes; the function verifies the caller is assigned to the lead before
      // returning the complete history.
      const res = await base44.functions.invoke('getLeadActivities', { lead_ids: leadIds });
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
      const results = await Promise.all([
        base44.entities.Quote.filter({ customer_id: linkedCustomer.id }, '-created_date', 50),
        ...childLeadIds.map(cid => base44.entities.Quote.filter({ lead_id: cid }, '-created_date', 50)),
      ]);
      // Deduplicate by quote id
      const seen = new Set();
      return results.flat().filter(q => { if (seen.has(q.id)) return false; seen.add(q.id); return true; })
        .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: !!linkedCustomer?.id,
  });

  // Fetch email logs for all customer quotes
  const quoteIds = customerQuotes.map(q => q.id);
  const { data: allEmailLogs = [] } = useQuery({
    queryKey: ['leadEmailLogs', quoteIds.join(',')],
    queryFn: async () => {
      if (!quoteIds.length) return [];
      const results = await Promise.all(quoteIds.map(qid => base44.entities.EmailLog.filter({ quote_id: qid }, '-created_date', 50)));
      return results.flat().sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: quoteIds.length > 0 && open,
  });

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploadingPhoto(true);
    const existing = lead.project_photos || [];
    const newPhotos = [];
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      newPhotos.push({ url: file_url, name: file.name });
    }
    await base44.entities.Lead.update(lead.id, { project_photos: [...existing, ...newPhotos] });
    onLeadUpdate();
    setUploadingPhoto(false);
    toast.success(`${newPhotos.length} photo(s) uploaded`);
    e.target.value = '';
  };

  const handlePhotoDelete = async (idx) => {
    const updated = (lead.project_photos || []).filter((_, i) => i !== idx);
    await base44.entities.Lead.update(lead.id, { project_photos: updated });
    onLeadUpdate();
  };

  const logActivity = async (activityData) => {
    await base44.entities.LeadActivity.create({
      ...activityData,
      lead_id: lead.id,
      actor_email: currentUser?.email || '',
      actor_name: currentUser?.full_name || '',
    });
    queryClient.invalidateQueries({ queryKey: ['leadActivities', lead.id] });
  };

  const handleStatusChange = async (newStatus) => {
    const oldStatus = lead.status;
    // No Opportunity requires a closing reason — defer the update until the
    // reason is captured via the dedicated dialog.
    if (newStatus === 'No Opportunity' && oldStatus !== newStatus) {
      setPendingStatusChange({ oldStatus, newStatus });
      setShowNoOpportunityPrompt(true);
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

  const confirmNoOpportunityStatus = async ({ closing_reason_category, closing_reason_notes }) => {
    if (!pendingStatusChange) return;
    const { oldStatus, newStatus } = pendingStatusChange;
    await base44.entities.Lead.update(lead.id, {
      status: newStatus,
      closing_reason_category,
      closing_reason_notes,
    });
    await logActivity({
      type: 'status_change',
      title: `Status changed: ${oldStatus} → ${newStatus} (${closing_reason_category})`,
      old_status: oldStatus,
      new_status: newStatus,
    });
    onLeadUpdate();
    setShowNoOpportunityPrompt(false);
    setPendingStatusChange(null);
    toast.success(`Marked No Opportunity — ${closing_reason_category}`);
  };

  const handleClosingReasonSave = async (field, value) => {
    await base44.entities.Lead.update(lead.id, { [field]: value });
    onLeadUpdate();
  };

  const handleTransferAttachments = async () => {
    if (!selectedTransferAttachments.length || !customerQuotes.length) return;
    setTransferring(true);
    // Find the most recent quote for this lead's customer
    const targetQuote = customerQuotes[0];
    for (const att of selectedTransferAttachments) {
      await base44.entities.QuoteAttachment.create({
        quote_id: targetQuote.id,
        file_name: att.name,
        file_url: att.url,
        file_type: att.content_type || (att.url?.match(/\.(png|jpg|jpeg|gif|webp)/i) ? 'image/' + att.url.split('.').pop() : 'application/octet-stream'),
        attachment_type: att.content_type?.startsWith('image') ? 'Photo' : 'Other',
      });
    }
    setSelectedTransferAttachments([]);
    setTransferring(false);
    toast.success(`${selectedTransferAttachments.length} attachment(s) transferred to quote ${targetQuote.quote_number}`);
  };

  const toggleTransferAttachment = (att) => {
    setSelectedTransferAttachments(prev =>
      prev.some(a => a.url === att.url)
        ? prev.filter(a => a.url !== att.url)
        : [...prev, att]
    );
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

  const handleDocUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploadingDoc(true);
    const existing = lead.lead_documents || [];
    const newDocs = [];
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      newDocs.push({ url: file_url, name: file.name, type: 'file', uploaded_at: new Date().toISOString() });
    }
    await base44.entities.Lead.update(lead.id, { lead_documents: [...existing, ...newDocs] });
    onLeadUpdate();
    setUploadingDoc(false);
    toast.success(`${newDocs.length} document(s) uploaded`);
    e.target.value = '';
  };

  const handleCreateDoc = async () => {
    if (!newDocName.trim()) return;
    setCreatingDoc(true);
    const existing = lead.lead_documents || [];
    const doc = { name: newDocName.trim(), content: newDocContent, type: 'note', created_at: new Date().toISOString() };
    await base44.entities.Lead.update(lead.id, { lead_documents: [...existing, doc] });
    onLeadUpdate();
    setNewDocName('');
    setNewDocContent('');
    setShowNewDoc(false);
    setCreatingDoc(false);
    toast.success('Document created');
  };

  const handleDeleteDoc = async (idx) => {
    const updated = (lead.lead_documents || []).filter((_, i) => i !== idx);
    await base44.entities.Lead.update(lead.id, { lead_documents: updated });
    onLeadUpdate();
  };

  const handleSiteVisitDateChange = async (date) => {
    const updates = { site_visit_date: date || null };
    if (!date) {
      updates.site_visit_start_time = null;
      updates.site_visit_end_time = null;
      updates.site_visit_time_window = null;
    }
    await base44.entities.Lead.update(lead.id, updates);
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
      setActiveTab('activity');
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

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-7xl max-h-[88dvh] flex flex-col p-0 overflow-y-auto overscroll-contain md:overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-6 pt-5 pb-4 border-b">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-lg font-bold">{lead.customer_name}</h2>
                {lead.booking_id && (
                  <span className="text-xs font-mono font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded">#{lead.booking_id}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                {(metaLeadType(lead) || lead.renovation_type) && (
                  <span className="text-xs text-muted-foreground">{metaLeadType(lead) || lead.renovation_type}</span>
                )}
                {lead.source && (
                  <span className="text-xs text-muted-foreground">· {lead.source}</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={handleCreateQuote}
                disabled={creatingQuote}
                title="Create a quote pre-filled with this lead's details"
                className="h-8 gap-1.5 text-xs font-semibold"
              >
                {creatingQuote
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <FilePlus2 className="w-3.5 h-3.5" />}
                Create Quote
              </Button>
              <LeadPrintReport
                lead={lead}
                linkedCustomer={linkedCustomer}
                customerQuotes={customerQuotes}
                activities={activities}
                emailLogs={allEmailLogs}
              />
              <Select value={lead.status} onValueChange={handleStatusChange}>
                <SelectTrigger className={`w-36 h-8 text-xs font-medium border-0 ${STATUS_COLORS[lead.status]}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_STATUSES.map(s => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Contact info */}
          <div className="flex flex-wrap gap-4 mt-3">
            {lead.email && (
              <a href={`mailto:${lead.email}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
                <Mail className="w-3.5 h-3.5" /> {lead.email}
              </a>
            )}
            {lead.phone && (
              <a href={`tel:${lead.phone}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
                <Phone className="w-3.5 h-3.5" /> {lead.phone}
              </a>
            )}
            <LeadAddressLink
              address={lead.address}
              city={lead.city}
              region={lead.region}
              postalCode={lead.postal_code}
            />
            {lead.assigned_to_name && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-secondary bg-secondary/10 px-2 py-0.5 rounded-full">
                <UserCheck className="w-3 h-3" /> {lead.assigned_to_name}
              </span>
            )}
          </div>

          {/* Lead Created Date & Creator — private leads only */}
          {lead.is_private && lead.created_date && (
            <div className="flex items-center gap-1.5 mt-2">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Lead Created: <strong>{format(new Date(lead.created_date), 'MMM d, yyyy h:mm a')}</strong></span>
              {lead.created_by_id && (() => {
                const creator = allUsers.find(u => u.id === lead.created_by_id);
                const creatorName = creator?.full_name || creator?.email || '';
                return creatorName ? (
                  <span className="text-xs text-muted-foreground">by <strong>{creatorName}</strong></span>
                ) : null;
              })()}
            </div>
          )}

          {/* Site Visit Date */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <CalendarClock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs text-muted-foreground">Site Visit:</span>
            <input
              type="date"
              value={lead.site_visit_date || ''}
              onChange={e => handleSiteVisitDateChange(e.target.value)}
              className="text-xs border border-input rounded-md px-2 py-0.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {lead.site_visit_time_window && (
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatSiteVisitWindow(lead.site_visit_time_window, lead.site_visit_start_time, lead.site_visit_end_time)}
                <button type="button" onClick={() => setShowSiteVisitTimePrompt(true)} className="text-primary hover:underline">edit</button>
              </span>
            )}
            {lead.site_visit_date && lead.quote_created_from_site_visit && (
              <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium">Quote Created ✓</span>
            )}
            {currentUser?.role !== 'user' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!lead.site_visit_date || !lead.assigned_to_email || notifyingRep}
              onClick={handleNotifySiteVisit}
              className="h-7 px-2 text-xs gap-1.5"
            >
              {notifyingRep ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Notify Rep
            </Button>
            )}
          </div>

          {/* Private Lead toggle — drives which contract template is used */}
          <div className="flex items-center gap-2 mt-3">
            <Switch
              id={`lead-private-${lead.id}`}
              checked={!!lead.is_private}
              onCheckedChange={async (checked) => {
                try {
                  await base44.entities.Lead.update(lead.id, { is_private: checked });
                  onLeadUpdate();
                  toast.success(checked ? 'Lead marked private — new quotes will use the TriCoast contract.' : 'Lead no longer private.');
                } catch (err) {
                  toast.error('Could not update lead: ' + (err?.message || err));
                }
              }}
            />
            <Label htmlFor={`lead-private-${lead.id}`} className="text-xs font-medium cursor-pointer">
              Private Lead
            </Label>
            {lead.is_private && (
              <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-medium">Uses TriCoast contract</span>
            )}
          </div>
          {currentUser?.role !== 'user' && <AICallActions lead={lead} />}
        </div>{/* end left column */}

          {/* Job Access Info — right column, editable site access details */}
          <div className="lg:col-span-2">
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <p className="text-xs font-semibold mb-2 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-muted-foreground" /> Job Access Info
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[10px] text-muted-foreground">Buzz Code</Label>
                <input
                  type="text"
                  defaultValue={lead.buzz_code || ''}
                  onBlur={e => handleJobAccessSave('buzz_code', e.target.value)}
                  placeholder="e.g. 1234"
                  className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">Lockbox Code</Label>
                <input
                  type="text"
                  defaultValue={lead.lockbox_code || ''}
                  onBlur={e => handleJobAccessSave('lockbox_code', e.target.value)}
                  placeholder="e.g. 5678"
                  className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">Concierge?</Label>
                <div className="flex items-center gap-2 h-[26px]">
                  <Switch
                    checked={!!lead.has_concierge}
                    onCheckedChange={(checked) => handleJobAccessSave('has_concierge', checked)}
                  />
                  <span className="text-xs text-muted-foreground">{lead.has_concierge ? 'Yes' : 'No'}</span>
                </div>
              </div>
              <div className={lead.has_concierge ? 'col-span-2 md:col-span-1' : 'col-span-2 md:col-span-1'}>
                <Label className="text-[10px] text-muted-foreground">Concierge Info</Label>
                <input
                  type="text"
                  defaultValue={lead.concierge_info || ''}
                  onBlur={e => handleJobAccessSave('concierge_info', e.target.value)}
                  placeholder="Name, phone, hours..."
                  className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">Secondary Contact</Label>
                <input
                  type="text"
                  defaultValue={lead.secondary_contact || ''}
                  onBlur={e => handleJobAccessSave('secondary_contact', e.target.value)}
                  placeholder="Name + phone"
                  className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <div className="col-span-2 md:col-span-1">
                <Label className="text-[10px] text-muted-foreground">Parking Instructions</Label>
                <input
                  type="text"
                  defaultValue={lead.parking_instructions || ''}
                  onBlur={e => handleJobAccessSave('parking_instructions', e.target.value)}
                  placeholder="e.g. Driveway, street only"
                  className="w-full text-xs border border-input rounded-md px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>
          </div>
        </div>{/* end right column */}
        </div>{/* end grid */}
        </div>

        {/* Tabs */}
        <div className="shrink-0 flex border-b px-6">
          {[
            { key: 'overview', label: 'Lead Overview', icon: <FileText className="w-3.5 h-3.5" /> },
            { key: 'edit', label: 'Edit Info', icon: <Pencil className="w-3.5 h-3.5" /> },
            { key: 'ai_calls', label: 'AI Calls', icon: <PhoneCall className="w-3.5 h-3.5" /> },
            { key: 'activity', label: 'Activity Log', icon: <Clock className="w-3.5 h-3.5" /> },
            { key: 'customer', label: 'Customer', icon: <User className="w-3.5 h-3.5" /> },
            { key: 'email', label: 'Send Email', icon: <Mail className="w-3.5 h-3.5" /> },
            { key: 'photos', label: 'Photos', icon: <Image className="w-3.5 h-3.5" /> },
            { key: 'attachments', label: 'Attachments', icon: <Paperclip className="w-3.5 h-3.5" />, badge: (lead.email_attachments || []).length },
            { key: 'documents', label: 'Documents', icon: <FileText className="w-3.5 h-3.5" />, badge: (lead.lead_documents || []).length },
            { key: 'emails', label: 'Email Thread', icon: <Inbox className="w-3.5 h-3.5" />, badge: allEmailLogs.length },
            { key: 'engagement', label: 'Quote Engagement', icon: <Eye className="w-3.5 h-3.5" />, badge: customerQuotes.filter(q => ['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status)).length },
            { key: 'discussion', label: 'Discussion', icon: <MessageSquare className="w-3.5 h-3.5" />, badge: (lead.conversation || []).length, hidden: true },
          ].filter(tab => !tab.hidden).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-3 text-xs font-medium border-b-2 transition-colors ${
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

        {/* Tab Content */}
        <div className="p-6 pb-28 sm:pb-6 md:min-h-0 md:flex-1 md:overflow-y-auto">

          {/* Lead Overview */}
          {activeTab === 'overview' && (
            <div className="space-y-3">
              {/* Quick activity logging right on the overview */}
              <LeadOverviewActivityCard
                lead={lead}
                currentUser={currentUser}
                activities={activities}
                onLogged={() => queryClient.invalidateQueries({ queryKey: ['leadActivities', lead?.id, (allLeads || []).map(l => l.id).join(',')] })}
                onViewAll={() => setActiveTab('activity')}
              />

              {/* Win / Loss Reason — moved from header */}
              {(lead.status === 'Sold' || lead.status === 'Lost' || lead.status === 'No Opportunity') && (
                <div className={`rounded-lg border p-3 ${lead.status === 'Sold' ? 'bg-emerald-50 border-emerald-200' : lead.status === 'No Opportunity' ? 'bg-slate-50 border-slate-200' : 'bg-red-50 border-red-200'}`}>
                  <p className={`text-xs font-semibold mb-2 ${lead.status === 'Sold' ? 'text-emerald-700' : lead.status === 'No Opportunity' ? 'text-slate-600' : 'text-red-700'}`}>
                    {lead.status === 'Sold' ? '🏆 Reason for Win' : lead.status === 'No Opportunity' ? '🚫 Reason — No Opportunity' : '📋 Reason for Loss'}
                  </p>
                  <div className="flex flex-col gap-2">
                    <Select
                      value={lead.closing_reason_category || ''}
                      onValueChange={v => handleClosingReasonSave('closing_reason_category', v)}
                    >
                      <SelectTrigger className="h-8 text-xs bg-white">
                        <SelectValue placeholder="Select a reason..." />
                      </SelectTrigger>
                      <SelectContent>
                        {lead.status === 'Sold'
                          ? ['Strong Relationship', 'Best Value', 'Referral', 'Price', 'Timeline', 'Other'].map(r => (
                              <SelectItem key={r} value={r}>{r}</SelectItem>
                            ))
                          : lead.status === 'No Opportunity'
                          ? ['Duplicate lead','Outside of service area','Customer information missing','Customer unreachable','Service not offered','Wrong program','Test lead','Other'].map(r => (
                              <SelectItem key={r} value={r}>{r}</SelectItem>
                            ))
                          : ['Quoted - Over CX budget','Quoted Virtually - Over CX budget','Quoted - Unrealistic Timeline for Completion','Quoted - Not approved for HD finance','Quoted - No response after','Quoted - Work already completed','Quoted - Hired another contractor','Quoted - Reno on hold for now','Other'].map(r => (
                              <SelectItem key={r} value={r}>{r}</SelectItem>
                            ))}
                      </SelectContent>
                    </Select>
                    <textarea
                      defaultValue={lead.closing_reason_notes || ''}
                      onBlur={e => handleClosingReasonSave('closing_reason_notes', e.target.value)}
                      placeholder={lead.closing_reason_category === 'Other' ? 'Please specify the reason...' : 'Add notes (optional)...'}
                      rows={2}
                      className={`w-full text-xs rounded-md border px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring bg-white ${lead.closing_reason_category === 'Other' && !lead.closing_reason_notes ? 'border-amber-400' : 'border-input'}`}
                    />
                  </div>
                </div>
              )}

              {/* Project Photo Links — moved from header */}
              {lead.project_photo_urls?.length > 0 && (
                <div className="flex flex-wrap gap-2">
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

              <MetaLeadAnswers lead={lead} />

              <AICallHistorySummary lead={lead} allLeads={allLeads} />

              <LeadProjectSummary lead={lead} linkedCustomer={linkedCustomer} customerQuotes={customerQuotes} childLeads={childLeads} isParentLead={isParentLead} onClose={onClose} />
            </div>
          )}

          {/* Edit Lead Info */}
          {activeTab === 'edit' && editForm && (
            <div className="space-y-4 max-w-3xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                              {u.full_name || u.email}{u.role && u.role !== 'user' ? ` (${u.role})` : ''}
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
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Booking ID</Label>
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
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => { setActiveTab('overview'); }}>Cancel</Button>
                <Button onClick={handleSaveEdit} disabled={savingEdit || !editForm.customer_name?.trim()} className="gap-2">
                  {savingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </div>
          )}

          {/* AI Call History */}
          {activeTab === 'ai_calls' && (
            <AICallHistory lead={lead} allLeads={allLeads} open={open} />
          )}

          {/* Activity Log */}
          {activeTab === 'activity' && (
            <LeadActivityLog
              activities={activities}
              loadingActivities={loadingActivities}
              currentUser={currentUser}
              lead={lead}
              allLeads={allLeads}
              onActivityUpdated={() => queryClient.invalidateQueries({ queryKey: ['leadActivities', lead?.id, (allLeads || []).map(l => l.id).join(',')] })}
            />
          )}

          {/* Customer */}
          {activeTab === 'customer' && (
            <div>
              {loadingCustomer ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : !linkedCustomer ? (
                <div className="text-center py-10 text-muted-foreground">
                  <User className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No customer linked to this lead yet.</p>
                  <p className="text-xs mt-1">A customer record is created when a quote is made for this lead.</p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Customer Info */}
                  <div className="bg-muted/30 rounded-xl p-4 space-y-2">
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                      <User className="w-4 h-4 text-primary" /> Customer Profile
                    </h3>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Name</p>
                        <p className="font-medium">{lead.customer_name || linkedCustomer.name || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Region</p>
                        <p className="font-medium">{linkedCustomer.region || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Email</p>
                        {linkedCustomer.email
                          ? <a href={`mailto:${linkedCustomer.email}`} className="text-primary hover:underline font-medium">{linkedCustomer.email}</a>
                          : <p className="font-medium">—</p>
                        }
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Phone</p>
                        {linkedCustomer.phone
                          ? <a href={`tel:${linkedCustomer.phone}`} className="text-primary hover:underline font-medium">{linkedCustomer.phone}</a>
                          : <p className="font-medium">—</p>
                        }
                      </div>
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground">Address</p>
                        <p className="font-medium">{linkedCustomer.address || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Assigned Rep</p>
                        <p className="font-medium">{linkedCustomer.assigned_to_name || '—'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Signed Contracts */}
                  {(() => {
                    const contracts = customerQuotes.filter(q => q.status === 'Sold' && q.customer_signature);
                    const otherQuotes = customerQuotes.filter(q => !(q.status === 'Sold' && q.customer_signature));
                    return (
                      <>
                        <div>
                          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                            <FileText className="w-4 h-4 text-emerald-600" /> Signed Contracts ({contracts.length})
                          </h3>
                          {contracts.length === 0 ? (
                            <p className="text-xs text-muted-foreground text-center py-3">No signed contracts yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {contracts.map(q => (
                                <div
                                  key={q.id}
                                  className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-100 rounded-lg hover:bg-emerald-100 cursor-pointer transition-colors"
                                  onClick={() => { onClose(); navigate(`/quote/${q.id}`); }}
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <p className="text-sm font-medium font-mono text-emerald-700">{q.quote_number}</p>
                                      <span className="text-xs bg-emerald-600 text-white px-1.5 py-0.5 rounded-full">Signed</span>
                                    </div>
                                    <p className="text-xs text-emerald-600 mt-0.5">{q.renovation_type}</p>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <p className="text-sm font-semibold text-emerald-700">{formatCurrency(q.total)}</p>
                                    <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                            <FileText className="w-4 h-4 text-primary" /> Other Quotes ({otherQuotes.length})
                          </h3>
                          {otherQuotes.length === 0 ? (
                            <p className="text-xs text-muted-foreground text-center py-3">No other quotes.</p>
                          ) : (
                            <div className="space-y-2">
                              {otherQuotes.map(q => (
                                <div
                                  key={q.id}
                                  className="flex items-center justify-between p-3 bg-muted/30 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                                  onClick={() => { onClose(); navigate(`/quote/${q.id}`); }}
                                >
                                  <div>
                                    <p className="text-sm font-medium font-mono text-primary">{q.quote_number}</p>
                                    <p className="text-xs text-muted-foreground">{q.renovation_type} · {q.status}</p>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <p className="text-sm font-semibold">{formatCurrency(q.total)}</p>
                                    <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Send Email */}
          {activeTab === 'email' && (
            <div className="space-y-4">
              {!lead.email && !lead.assigned_to_email ? (
                <div className="text-center py-10 text-muted-foreground">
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
                      <p className="text-[10px] text-muted-foreground mt-1">{lead.assigned_to_name}</p>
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
          {/* Attachments */}
          {activeTab === 'attachments' && (
            <div className="space-y-3">
              {(lead.email_attachments || []).length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <Paperclip className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No attachments from the lead email.</p>
                </div>
              ) : (
                <>
                  {customerQuotes.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
                      Select attachments below to transfer them to quote <strong>{customerQuotes[0]?.quote_number}</strong>.
                    </div>
                  )}
                  <div className="space-y-2">
                    {(lead.email_attachments || []).map((att, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg border">
                        {customerQuotes.length > 0 && (
                          <Checkbox
                            checked={selectedTransferAttachments.some(a => a.url === att.url)}
                            onCheckedChange={() => toggleTransferAttachment({ ...att })}
                          />
                        )}
                        <div className="p-2 bg-red-50 rounded-lg shrink-0">
                          <FileText className="w-5 h-5 text-red-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{att.name}</p>
                          <p className="text-xs text-muted-foreground">{att.content_type}</p>
                        </div>
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={att.name}
                          className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </a>
                      </div>
                    ))}
                  </div>
                  {customerQuotes.length > 0 && (
                    <Button
                      onClick={handleTransferAttachments}
                      disabled={transferring || selectedTransferAttachments.length === 0}
                      size="sm"
                      className="w-full gap-2"
                    >
                      {transferring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                      {transferring ? 'Transferring...' : `Transfer ${selectedTransferAttachments.length || ''} to Quote`.trim()}
                    </Button>
                  )}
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
                <div className="text-center py-10 text-muted-foreground">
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
                          onClick={() => { onClose(); navigate(`/quote/${q.id}`); }}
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

          {/* Documents */}
          {activeTab === 'documents' && (
            <div className="space-y-4">
              {/* Action buttons */}
              <div className="flex gap-2">
                <label className={`flex-1 flex items-center justify-center gap-2 border-2 border-dashed rounded-xl p-3 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 text-sm text-muted-foreground ${uploadingDoc ? 'opacity-50 pointer-events-none' : ''}`}>
                  <input type="file" multiple className="hidden" onChange={handleDocUpload} />
                  {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploadingDoc ? 'Uploading...' : 'Upload File'}
                </label>
                <button
                  onClick={() => setShowNewDoc(v => !v)}
                  className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed rounded-xl p-3 text-sm text-muted-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors"
                >
                  <FileText className="w-4 h-4" /> Create Document
                </button>
              </div>

              {/* New doc form */}
              {showNewDoc && (
                <div className="border rounded-xl p-4 space-y-3 bg-muted/20">
                  <p className="text-sm font-semibold">New Document</p>
                  <Input
                    placeholder="Document name..."
                    value={newDocName}
                    onChange={e => setNewDocName(e.target.value)}
                  />
                  <Textarea
                    placeholder="Document content / notes..."
                    value={newDocContent}
                    onChange={e => setNewDocContent(e.target.value)}
                    rows={5}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setShowNewDoc(false)} className="flex-1">Cancel</Button>
                    <Button size="sm" onClick={handleCreateDoc} disabled={creatingDoc || !newDocName.trim()} className="flex-1 gap-1">
                      {creatingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                      Save
                    </Button>
                  </div>
                </div>
              )}

              {/* Document list */}
              {(lead.lead_documents || []).length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <FileText className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No documents yet. Upload a file or create a new document.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {(lead.lead_documents || []).map((doc, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 bg-muted/30 rounded-lg border">
                      <div className={`p-2 rounded-lg shrink-0 ${doc.type === 'note' ? 'bg-amber-50' : 'bg-blue-50'}`}>
                        <FileText className={`w-4 h-4 ${doc.type === 'note' ? 'text-amber-500' : 'text-blue-500'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{doc.name}</p>
                        <p className="text-xs text-muted-foreground">{doc.type === 'note' ? 'Text Document' : 'Uploaded File'} · {doc.uploaded_at || doc.created_at ? format(new Date(doc.uploaded_at || doc.created_at), 'MMM d, yyyy') : ''}</p>
                        {doc.type === 'note' && doc.content && (
                          <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap line-clamp-3">{doc.content}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {doc.url && (
                          <a href={doc.url} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded hover:bg-muted transition-colors" title="Open">
                            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                          </a>
                        )}
                        <button onClick={() => handleDeleteDoc(i)} className="p-1.5 rounded hover:bg-red-50 transition-colors" title="Delete">
                          <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-red-500" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Photos */}
          {activeTab === 'photos' && (
            <div className="space-y-4">
              {/* Upload button */}
              <label className={`flex items-center justify-center gap-2 w-full border-2 border-dashed rounded-xl p-5 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 ${uploadingPhoto ? 'opacity-50 pointer-events-none' : ''}`}>
                <input type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoUpload} />
                {uploadingPhoto
                  ? <><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /><span className="text-sm text-muted-foreground">Uploading...</span></>
                  : <><Upload className="w-5 h-5 text-muted-foreground" /><span className="text-sm text-muted-foreground">Click to upload project photos</span></>
                }
              </label>

              {/* Uploaded photos grid */}
              {(lead.project_photos || []).length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Image className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No photos uploaded yet.</p>
                </div>
              ) : (
                <>
                  {customerQuotes.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
                      Click photos to select them, then transfer to quote <strong>{customerQuotes[0]?.quote_number}</strong>.
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-3">
                    {(lead.project_photos || []).map((photo, i) => {
                      const isSelected = selectedTransferAttachments.some(a => a.url === photo.url);
                      return (
                        <div
                          key={i}
                          className={`relative group rounded-lg overflow-hidden border bg-muted aspect-square cursor-pointer transition-all ${isSelected ? 'ring-2 ring-primary ring-offset-1' : ''}`}
                          onClick={() => customerQuotes.length > 0 && toggleTransferAttachment({ url: photo.url, name: photo.name, content_type: 'image/jpeg' })}
                        >
                          <img src={photo.url} alt={photo.name} className="w-full h-full object-cover" />
                          {isSelected && (
                            <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                              <span className="text-white text-[10px] font-bold">✓</span>
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2"
                            onClick={e => e.stopPropagation()}>
                            <a href={photo.url} target="_blank" rel="noopener noreferrer" className="p-1.5 bg-white/20 rounded-lg hover:bg-white/40 transition-colors">
                              <ExternalLink className="w-4 h-4 text-white" />
                            </a>
                            <button onClick={() => handlePhotoDelete(i)} className="p-1.5 bg-white/20 rounded-lg hover:bg-red-500/70 transition-colors">
                              <Trash2 className="w-4 h-4 text-white" />
                            </button>
                          </div>
                          <p className="absolute bottom-0 left-0 right-0 px-2 py-1 text-xs text-white bg-black/40 truncate">{photo.name}</p>
                        </div>
                      );
                    })}
                  </div>
                  {customerQuotes.length > 0 && selectedTransferAttachments.some(a => a.content_type?.startsWith('image')) && (
                    <Button
                      onClick={handleTransferAttachments}
                      disabled={transferring}
                      size="sm"
                      className="w-full gap-2"
                    >
                      {transferring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                      {transferring ? 'Transferring...' : `Transfer ${selectedTransferAttachments.filter(a => a.content_type?.startsWith('image')).length} photo(s) to Quote`}
                    </Button>
                  )}
                </>
              )}

              {/* Email photo links from parsed email */}
              {(lead.project_photo_urls || []).length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">Links from Email</p>
                  <div className="space-y-1">
                    {lead.project_photo_urls.map((url, i) => (
                      <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs text-primary hover:underline">
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" /> {url}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
      <NoOpportunityReasonDialog
        open={showNoOpportunityPrompt}
        lead={lead}
        onConfirm={confirmNoOpportunityStatus}
        onClose={() => {
          setShowNoOpportunityPrompt(false);
          setPendingStatusChange(null);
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