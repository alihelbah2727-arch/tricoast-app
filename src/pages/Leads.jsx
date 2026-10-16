import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, UserCheck, LayoutList, Calendar, AlertTriangle, Upload, Hammer, FileText, Filter, FileDown } from 'lucide-react';
import LeadsTable from '@/components/leads/LeadsTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Link, useSearchParams } from 'react-router-dom';
import LeadsByRepChart from '@/components/leads/LeadsByRepChart';
import { exportLeadsToExcel } from '@/lib/exportLeadsExcel';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import FollowUpCalendar from '@/components/leads/FollowUpCalendar';
import BulkImportDialog from '@/components/leads/BulkImportDialog';
import AddressAutocompleteInput from '@/components/scheduling/AddressAutocompleteInput';
import UpcomingActivities from '@/components/leads/UpcomingActivities';
import NonactionedLeadsBanner from '@/components/leads/NonactionedLeadsBanner';
import MissingLocationBackfill from '@/components/leads/MissingLocationBackfill';
import LeadsGlobalFilters from '@/components/leads/LeadsGlobalFilters';
import LeadsSummaryCard from '@/components/leads/LeadsSummaryCard';
import NewQuoteDialog from '@/components/quote/NewQuoteDialog';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import LeadsAnalytics from '@/components/leads/LeadsAnalytics';
import RegionDashboard from '@/components/leads/RegionDashboard';
import { BarChart2, MapPin } from 'lucide-react';
import { LEAD_TYPES, renovationTypesForLeadType } from '@/lib/leadTypeMap';
import { useAllUsers } from '@/lib/useAllUsers';

const DEFAULT_RENOVATION_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];
const SOURCES = ['Walk-in', 'Phone', 'Online', 'Home Depot', 'Referral', 'Other'];
const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity', 'Cancelled'];

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-700',
};

const CANADIAN_REGIONS = ['Alberta','Calgary','Edmonton','Red Deer','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Manitoba','New Brunswick','Newfoundland and Labrador','Northwest Territories','Nova Scotia','Nunavut','Ontario','GTA','Ottawa','Prince Edward Island','Quebec','Montreal','Quebec City','Saskatchewan','Yukon'];

const EMPTY_FORM = {
  booking_id: '',
  customer_name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  postal_code: '',
  lead_type: '',
  renovation_type: '',
  project_type: '',
  region: '',
  store_number: '',
  store_name: '',
  assigned_to_email: '',
  assigned_to_name: '',
  status: 'New',
  notes: '',
  source: '',
  site_visit_date: '',
  site_visit_time_window: '',
  site_visit_start_time: '',
  site_visit_end_time: '',
};

export default function Leads() {
  // Persist search + filters to sessionStorage so navigating away and coming
  // back (browser back / in-app navigation) restores the same view.
  const FILTER_KEY = 'leadsFilters';
  const storedFilters = useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}'); } catch { return {}; }
  }, []);
  const [search, setSearch] = useState(storedFilters.search || '');
  const [statusFilter, setStatusFilter] = useState(storedFilters.statusFilter || 'All');
  const [leadTypeFilter, setLeadTypeFilter] = useState(storedFilters.leadTypeFilter || 'all');
  const [renoFilter, setRenoFilter] = useState(storedFilters.renoFilter || 'all');
  const [repFilter, setRepFilter] = useState(storedFilters.repFilter || 'all');
  const [regionFilter, setRegionFilter] = useState(storedFilters.regionFilter || 'all');
  const [dateFrom, setDateFrom] = useState(storedFilters.dateFrom || '');
  const [dateTo, setDateTo] = useState(storedFilters.dateTo || '');
  const [staleOnly, setStaleOnly] = useState(!!storedFilters.staleOnly);
  const [currentUser, setCurrentUser] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [selectedLeadInitialTab, setSelectedLeadInitialTab] = useState('overview');
  const [activeView, setActiveView] = useState('leads');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [quotePrompt, setQuotePrompt] = useState(null); // { leadId, quoteId }
  const [showNewQuoteDialog, setShowNewQuoteDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState(null);
  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  const [privateLeadNumber, setPrivateLeadNumber] = useState('');
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const generatePrivateLeadNumber = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `PL-${num}`;
  };

  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });

  const RENOVATION_TYPES = renoSettings.length > 0
    ? (() => { try { return JSON.parse(renoSettings[0].value); } catch { return DEFAULT_RENOVATION_TYPES; } })()
    : DEFAULT_RENOVATION_TYPES;

  useEffect(() => {
    base44.auth.me().then(setCurrentUser);
  }, []);

  // Persist search + filters so the view is restored when returning to this page
  useEffect(() => {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({
      search, statusFilter, leadTypeFilter, renoFilter, repFilter, regionFilter, dateFrom, dateTo, staleOnly,
    }));
  }, [search, statusFilter, leadTypeFilter, renoFilter, repFilter, regionFilter, dateFrom, dateTo, staleOnly]);

  const isAdmin = currentUser?.role === 'admin';
  const isDataAdmin = currentUser?.role === 'data_admin';

  // Fetch all leads
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads', currentUser?.email],
    queryFn: () => {
      if (!currentUser) return [];
      if (isAdmin || isDataAdmin) return base44.entities.Lead.list('-created_date', 5000);
      return base44.entities.Lead.filter({ assigned_to_email: currentUser.email }, '-created_date', 5000);
    },
    enabled: !!currentUser,
  });

  // Fetch all quotes (to display on lead cards)
  const { data: allQuotes = [] } = useQuery({
    queryKey: ['quotes-for-leads'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all reports (for progress tracking)
  const { data: allReports = [] } = useQuery({
    queryKey: ['reports-for-leads'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all material orders (for progress tracking)
  const { data: allMaterialOrders = [] } = useQuery({
    queryKey: ['material-orders-for-leads'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch online material line items with ETAs (for "Online Materials Ordered" step)
  const { data: onlineMaterialItems = [] } = useQuery({
    queryKey: ['online-material-items-leads'],
    queryFn: () => base44.entities.MaterialLineItem.filter({ source: 'Online', eta: { $exists: true } }, '-created_date', 2000),
    enabled: !!currentUser,
  });

  // Map quote_id → earliest ETA for any online item (triggers "Online Materials Ordered")
  const onlineOrderDateByQuote = useMemo(() => {
    const map = {};
    onlineMaterialItems.forEach(item => {
      if (!item.quote_id || !item.eta) return;
      if (!map[item.quote_id] || item.eta < map[item.quote_id]) {
        map[item.quote_id] = item.eta;
      }
    });
    return map;
  }, [onlineMaterialItems]);

  // Fetch all activity logs (to display on lead cards)
  const { data: allActivityLogs = [] } = useQuery({
    queryKey: ['activity-logs-for-leads'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch lead activity logs (to flag nonactioned leads — no activity in 48h+)
  const { data: allLeadActivities = [] } = useQuery({
    queryKey: ['lead-activities-for-flag', currentUser?.email],
    queryFn: () => base44.entities.LeadActivity.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch stores for the form
  const { data: stores = [] } = useQuery({
    queryKey: ['stores'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 2000),
  });

  // Full user directory for the Assign To dropdown. useAllUsers uses the
  // server-side listAllUsers helper (service role), so data_admin and other
  // non-admin roles see every assignable user instead of just their own
  // record (which is all User.list() returns under RLS for non-admins).
  const { data: allUsers = [] } = useAllUsers();

  const salesReps = useMemo(() => {
    const list = allUsers.filter(u => u.role !== 'admin');
    // Always include the current user so the Assign dropdown isn't empty
    if (currentUser?.email && !list.some(u => u.email === currentUser.email)) {
      list.push(currentUser);
    }
    return list.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, currentUser]);

  // Everyone selectable in the "Assign To" dropdown — includes admins, so a
  // lead can be handed to any user regardless of role. autoAssign still draws
  // from salesReps (non-admins) to keep automatic routing on the sales team.
  const assignableUsers = useMemo(() => {
    const list = [...allUsers];
    if (currentUser?.email && !list.some(u => u.email === currentUser.email)) {
      list.push(currentUser);
    }
    return list.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, currentUser]);

  // Rep capacity/availability rules (Lead Automation)
  const { data: repCapacityConfigs = [] } = useQuery({
    queryKey: ['rep-capacity-configs'],
    queryFn: () => base44.entities.RepCapacityConfig.list('-created_date', 300),
  });

  // Store → rep routing (Lead Automation)
  const { data: storeAssignments = [] } = useQuery({
    queryKey: ['store-assignments'],
    queryFn: () => base44.entities.StoreAssignment.list('-created_date', 1000),
  });

  // Lead type → rep routing (Lead Automation)
  const { data: leadTypeAssignments = [] } = useQuery({
    queryKey: ['lead-type-assignments'],
    queryFn: () => base44.entities.LeadTypeAssignment.list('-created_date', 1000),
  });

  const OPEN_ASSIGN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];
  const openCountByRep = useMemo(() => {
    const m = {};
    leads.forEach(l => {
      if (l.assigned_to_email && OPEN_ASSIGN_STATUSES.includes(l.status)) {
        m[l.assigned_to_email] = (m[l.assigned_to_email] || 0) + 1;
      }
    });
    return m;
  }, [leads]);

  // Distinct (email, name) pairs of reps that appear on leads — drives the global Rep filter.
  const repOptions = useMemo(() =>
    Array.from(new Map(
      leads.filter(l => l.assigned_to_email && l.assigned_to_name).map(l => [l.assigned_to_email, l.assigned_to_name])
    ).entries()),
  [leads]);

  // Open lead card when navigated from global search (?leadId=...)
  useEffect(() => {
    const leadId = searchParams.get('leadId');
    if (leadId && leads.length > 0) {
      setSelectedLeadId(leadId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, leads]);

  const selectedLead = selectedLeadId ? (leads.find(l => l.id === selectedLeadId) || null) : null;

  // Auto-assign: respect Lead Automation rules (active, leave windows, max open leads),
  // store → rep routing, and lead-type → rep routing; fall back to active rep with the lightest load.
  const autoAssign = (region, storeNumber, renovationType) => {
    if (!salesReps.length) return { email: '', name: '' };

    const cfgByRep = {};
    repCapacityConfigs.forEach(c => { if (c.rep_email) cfgByRep[c.rep_email] = c; });
    const today = new Date().toISOString().slice(0, 10);

    const isAvailable = (email) => {
      const cfg = cfgByRep[email];
      if (!cfg) return true; // no config = available
      if (cfg.is_active === false) return false;
      if (cfg.on_leave) return false;
      if (cfg.leave_start_date) {
        const start = cfg.leave_start_date;
        const end = cfg.leave_end_date || '2999-12-31';
        if (today >= start && today <= end) return false;
      }
      return true;
    };
    const hasCapacity = (email) => {
      const cfg = cfgByRep[email];
      if (!cfg || !cfg.max_open_leads || cfg.max_open_leads <= 0) return true;
      return (openCountByRep[email] || 0) < cfg.max_open_leads;
    };

    const eligible = (r) => r.email && isAvailable(r.email) && hasCapacity(r.email);

    // 1. Reps explicitly routed to this store via StoreAssignment
    const routedRepEmails = storeNumber
      ? storeAssignments.filter(a => a.store_number === storeNumber).map(a => a.rep_email)
      : [];
    const routedReps = routedRepEmails.length
      ? salesReps.filter(r => routedRepEmails.includes(r.email) && eligible(r))
      : [];

    // 2. Reps routed to this lead type via LeadTypeAssignment (when store routing yields no one)
    const typedRepEmails = renovationType
      ? leadTypeAssignments.filter(a => a.renovation_type === renovationType).map(a => a.rep_email)
      : [];
    const typedReps = routedReps.length === 0 && typedRepEmails.length
      ? salesReps.filter(r => typedRepEmails.includes(r.email) && eligible(r))
      : [];

    // 3. Fallback: all available reps with capacity
    const eligibleReps = salesReps.filter(eligible);
    const pool = routedReps.length > 0 ? routedReps : (typedReps.length > 0 ? typedReps : eligibleReps);
    if (pool.length === 0) return { email: '', name: '' };

    // Pick the rep with the fewest open leads
    const repCounts = {};
    pool.forEach(r => { repCounts[r.email] = openCountByRep[r.email] || 0; });

    const minRep = pool.reduce((prev, curr) =>
      (repCounts[curr.email] || 0) < (repCounts[prev.email] || 0) ? curr : prev
    );

    return { email: minRep.email, name: minRep.full_name };
  };

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const lead = await base44.entities.Lead.create(data);
      if (data.site_visit_date) {
        const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
        const quoteId = res?.data?.quote_id || res?.data?.quoteId;
        return { lead, quoteId };
      }
      return { lead, quoteId: null };
    },
    onSuccess: ({ lead, quoteId }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      closeForm();
      if (quoteId) setQuotePrompt({ leadId: lead.id, quoteId });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data, previousPhone, previousAssignedEmail }) => {
      await base44.entities.Lead.update(id, data);
      // Keep linked quotes' customer phone (and email) in sync when the lead's number changes,
      // so the quote builder SMS dialog shows the updated number.
      if ((data.phone !== undefined && data.phone !== previousPhone) || data.city !== undefined || data.postal_code !== undefined) {
        try { await base44.functions.invoke('syncLeadContactToQuotes', { lead_id: id }); } catch {}
      }
      // When the assigned rep changes, email the new consultant a "new lead" notification.
      const prevEmail = (previousAssignedEmail || '').trim().toLowerCase();
      const newEmail = (data.assigned_to_email || '').trim().toLowerCase();
      if (newEmail && newEmail !== prevEmail) {
        try {
          await base44.functions.invoke('notifyLeadReassigned', {
            lead_id: id,
            assigned_to_email: data.assigned_to_email,
            assigned_to_name: data.assigned_to_name,
            assigned_by_email: currentUser?.email || '',
          });
        } catch (notifyErr) {
          console.warn('notifyLeadReassigned failed:', notifyErr?.message || notifyErr);
        }
      }
    },
    // Optimistically apply the edit to the cached lead list so the UI reflects it instantly
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: ['leads'] });
      const previousLeads = queryClient.getQueriesData({ queryKey: ['leads'] });
      queryClient.setQueriesData({ queryKey: ['leads'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map(l => (l.id === id ? { ...l, ...data } : l));
      });
      return { previousLeads };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousLeads) {
        context.previousLeads.forEach(([key, val]) => queryClient.setQueryData(key, val));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote'] });
      closeForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.functions.invoke('deleteLeadCascade', { lead_id: id }),
    // Optimistically remove the lead from the cached list before the server confirms
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['leads'] });
      const previousLeads = queryClient.getQueriesData({ queryKey: ['leads'] });
      queryClient.setQueriesData({ queryKey: ['leads'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.filter(l => l.id !== id);
      });
      return { previousLeads };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousLeads) {
        context.previousLeads.forEach(([key, val]) => queryClient.setQueryData(key, val));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes-for-leads'] });
    },
  });

  // Quick actions for LeadsTable rows
  const handleQuickEmail = (lead) => {
    if (!lead?.email) return;
    window.location.href = `mailto:${lead.email}`;
  };
  // After the quick "Log Call" popover logs the phone_call activity in place
  // (same as Action Items & Activities), refresh the activity-driven banners.
  const handleQuickLogCall = (lead) => {
    queryClient.invalidateQueries({ queryKey: ['lead-activities-for-flag'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingActivities'] });
  };
  const handleQuickCreateQuote = async (lead) => {
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
      const quoteId = res?.data?.quote_id || res?.data?.quoteId;
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      if (quoteId) setQuotePrompt({ leadId: lead.id, quoteId });
    } catch (err) {
      console.error('Quick create quote failed:', err);
    }
  };
  const handleQuickMoveToSold = (lead) => {
    if (lead.status === 'Sold') return;
    updateMutation.mutate({ id: lead.id, data: { status: 'Sold' } });
  };

  const openCreate = () => {
    setEditingLead(null);
    setIsPrivateLead(false);
    setPrivateLeadNumber('');
    setForm({
      ...EMPTY_FORM,
      // Pre-assign to self if sales rep
      assigned_to_email: !isAdmin && currentUser ? currentUser.email : '',
      assigned_to_name: !isAdmin && currentUser ? currentUser.full_name : '',
      // Pre-populate region from user's assigned region
      region: currentUser?.region || '',
    });
    setShowForm(true);
  };

  const openEdit = async (lead) => {
    // Fetch lead number if not present (for backwards compatibility)
    let leadNumber = lead.lead_number;
    if (!leadNumber && lead.id) {
      try {
        const res = await base44.functions.invoke('generateLeadNumber');
        leadNumber = res.data.lead_number;
      } catch (err) {
        console.error('Failed to generate lead number for existing lead:', err);
      }
    }
    setEditingLead(lead);
    setForm({
      booking_id: lead.booking_id || '',
      customer_name: lead.customer_name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      address: lead.address || '',
      city: lead.city || '',
      postal_code: lead.postal_code || '',
      lead_type: lead.lead_type || '',
      renovation_type: lead.renovation_type || '',
      project_type: lead.project_type || '',
      region: lead.region || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      assigned_to_email: lead.assigned_to_email || '',
      assigned_to_name: lead.assigned_to_name || '',
      status: lead.status || 'New',
      notes: lead.notes || '',
      source: lead.source || '',
      site_visit_date: lead.site_visit_date || '',
      site_visit_time_window: lead.site_visit_time_window || '',
      site_visit_start_time: lead.site_visit_start_time || '',
      site_visit_end_time: lead.site_visit_end_time || '',
      lead_number: leadNumber || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingLead(null); setDuplicateWarning(null); };

  const handleStoreChange = (storeNum) => {
    const store = stores.find(s => s.store_number === storeNum);
    const assigned = autoAssign(form.region, storeNum, form.renovation_type);
    setForm(p => ({
      ...p,
      store_number: storeNum,
      store_name: store?.store_name || '',
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleRegionChange = (region) => {
    const assigned = autoAssign(region, form.store_number, form.renovation_type);
    setForm(p => ({
      ...p,
      region,
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleRenoTypeChange = (renovationType) => {
    const assigned = autoAssign(form.region, form.store_number, renovationType);
    setForm(p => ({
      ...p,
      renovation_type: renovationType,
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleSubmit = async () => {
    const bookingIdValue = isPrivateLead && !form.booking_id ? generatePrivateLeadNumber() : form.booking_id;
    if (!form.customer_name.trim() || !bookingIdValue || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || (!isPrivateLead && !form.store_number) || !form.lead_type) return;
    if (editingLead) {
      updateMutation.mutate({ id: editingLead.id, data: form, previousPhone: editingLead.phone, previousAssignedEmail: editingLead.assigned_to_email });
      return;
    }

    const nameLower = form.customer_name.toLowerCase().trim();
    const emailLower = form.email.toLowerCase().trim();

    // Duplicate: same booking_id, same email, or same name+address
    const exactDupe = leads.find(l => {
      if (form.booking_id && l.booking_id && l.booking_id === form.booking_id) return true;
      if (emailLower && l.email?.toLowerCase().trim() === emailLower && l.customer_name?.toLowerCase().trim() === nameLower) return true;
      return false;
    });
    if (exactDupe) {
      setDuplicateWarning(exactDupe);
      return;
    }

    // Same customer name → link new quote under their existing lead instead of creating a duplicate
    const parentLead = nameLower
      ? leads.find(l =>
          l.customer_name?.toLowerCase().trim() === nameLower &&
          !l.parent_lead_id
        )
      : null;

    // Generate lead number for new leads
    let leadNumber = null;
    try {
      const res = await base44.functions.invoke('generateLeadNumber');
      leadNumber = res.data.lead_number;
    } catch (err) {
      console.error('Failed to generate lead number:', err);
    }

    createMutation.mutate({
      ...form,
      email: (form.email || '').trim().toLowerCase(),
      booking_id: bookingIdValue,
      source: isPrivateLead ? 'Private Lead' : form.source,
      parent_lead_id: parentLead ? parentLead.id : undefined,
    });
  };

  // Deduplicate: only show leads that are either top-level OR whose parent doesn't exist in the list
  // This prevents duplicate rows when the same customer has multiple leads without parent_lead_id set
  const deduplicatedLeads = (() => {
    const topLevel = leads.filter(l => !l.parent_lead_id);
    const children = leads.filter(l => !!l.parent_lead_id);
    // Group top-level leads by customer identity (email or name+phone)
    const seen = new Map(); // key -> earliest lead
    const extras = []; // leads that are duplicates of an already-seen lead
    for (const lead of topLevel) {
      const key = lead.email?.toLowerCase().trim()
        ? `${lead.email.toLowerCase().trim()}|${lead.customer_name?.toLowerCase().trim()}`
        : `${lead.customer_name?.toLowerCase().trim()}|${lead.phone?.trim()}`;
      if (!key) { seen.set(lead.id, lead); continue; }
      if (!seen.has(key)) {
        seen.set(key, lead);
      } else {
        extras.push(lead); // treat as child of the first seen
      }
    }
    // Re-attach extras as virtual children under their parent
    const primaryLeads = [...seen.values()];
    // Build a map: for each extra, find the primary by same key and attach
    const virtualChildren = [...children];
    for (const extra of extras) {
      const key = extra.email?.toLowerCase().trim()
        ? `${extra.email.toLowerCase().trim()}|${extra.customer_name?.toLowerCase().trim()}`
        : `${extra.customer_name?.toLowerCase().trim()}|${extra.phone?.trim()}`;
      const primary = seen.get(key);
      if (primary) {
        virtualChildren.push({ ...extra, parent_lead_id: primary.id });
      } else {
        primaryLeads.push(extra);
      }
    }
    return { primaryLeads, allChildren: virtualChildren };
  })();

  const matchesSearch = (l) => !search ||
    l.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
    l.email?.toLowerCase().includes(search.toLowerCase()) ||
    l.phone?.includes(search) ||
    l.address?.toLowerCase().includes(search.toLowerCase()) ||
    l.assigned_to_name?.toLowerCase().includes(search.toLowerCase()) ||
    l.lead_number?.includes(search) ||
    l.booking_id?.includes(search);

  // Leads with no activity in 48h+ (same logic as NonactionedLeadsBanner)
  const staleLeadIds = useMemo(() => {
    const now = Date.now();
    const STALE_MS = 48 * 60 * 60 * 1000;
    const toMs = (s) => { if (!s) return 0; const t = new Date(s).getTime(); return isNaN(t) ? 0 : t; };
    const lastActivityByLead = {};
    allLeadActivities.forEach(a => {
      if (!a.lead_id) return;
      const t = toMs(a.created_date);
      if (t && (!lastActivityByLead[a.lead_id] || t > lastActivityByLead[a.lead_id])) {
        lastActivityByLead[a.lead_id] = t;
      }
    });
    const ids = new Set();
    leads.forEach(l => {
      const conversationTs = Array.isArray(l.conversation)
        ? l.conversation.reduce((max, m) => { const t = toMs(m.timestamp); return t > max ? t : max; }, 0)
        : 0;
      const lastActivity = Math.max(
        toMs(l.updated_date), toMs(l.created_date), toMs(l.date_lead_captured),
        conversationTs, lastActivityByLead[l.id] || 0
      );
      const baseline = lastActivity || toMs(l.created_date) || toMs(l.date_lead_captured);
      if (baseline > 0 && (now - baseline) > STALE_MS) ids.add(l.id);
    });
    return ids;
  }, [leads, allLeadActivities]);

  const matchesOtherFilters = (l) => {
    const matchStatus = statusFilter === 'All' || l.status === statusFilter;
    const matchLeadType = leadTypeFilter === 'all' || l.lead_type === leadTypeFilter;
    const matchReno = renoFilter === 'all' || l.renovation_type === renoFilter;
    const matchRep = repFilter === 'all' || l.assigned_to_email === repFilter;
    const matchRegion = regionFilter === 'all' || l.region === regionFilter;
    const matchStale = !staleOnly || staleLeadIds.has(l.id);
    const leadDate = l.date_lead_captured || (l.created_date ? l.created_date.slice(0, 10) : null);
    const matchDateFrom = !dateFrom || (leadDate && leadDate >= dateFrom);
    const matchDateTo = !dateTo || (leadDate && leadDate <= dateTo);
    return matchStatus && matchLeadType && matchReno && matchRep && matchRegion && matchStale && matchDateFrom && matchDateTo;
  };

  // Funnel filter from ERP & POS tab (?funnel=open|quoted_not_sold|lost)
  const funnelParam = searchParams.get('funnel');
  const funnelLeadIds = useMemo(() => {
    if (!funnelParam) return null;
    const quotesByLead = {};
    allQuotes.forEach(q => { if (q.lead_id) (quotesByLead[q.lead_id] ||= []).push(q); });
    const ids = new Set();
    leads.forEach(l => {
      const ls = l.status;
      const lqs = quotesByLead[l.id] || [];
      if (funnelParam === 'lost') {
        if (ls === 'Lost' || ls === 'No Opportunity') ids.add(l.id);
      } else if (funnelParam === 'open') {
        if (ls !== 'Sold' && ls !== 'Lost' && ls !== 'No Opportunity' && lqs.length === 0) ids.add(l.id);
      } else if (funnelParam === 'quoted_not_sold') {
        if (ls !== 'Sold' && lqs.length > 0 && !lqs.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')) ids.add(l.id);
      }
    });
    return ids;
  }, [funnelParam, leads, allQuotes]);
  const funnelLabel = funnelParam === 'open' ? 'Open Leads (unquoted)'
    : funnelParam === 'quoted_not_sold' ? 'Quoted, Not Sold'
    : funnelParam === 'lost' ? 'Lost leads'
    : null;

  // Find child leads that match the search (so we can surface their parents)
  const matchingChildIds = new Set(
    deduplicatedLeads.allChildren
      .filter(c => matchesSearch(c))
      .map(c => c.parent_lead_id)
      .filter(Boolean)
  );

  // When a search term is active, flatten the customer-identity dedup so every
  // lead matching the term (e.g. a specific lead #) shows as its own top-level
  // row. Without this, a lead collapsed as a virtual child of another customer's
  // primary lead would never surface in the table (and could be hidden by row
  // pagination on the parent), even though global search finds it.
  const searchActive = !!search.trim();
  const filtered = searchActive
    ? leads.filter(l => {
        if (funnelLeadIds && !funnelLeadIds.has(l.id)) return false;
        return matchesSearch(l) && matchesOtherFilters(l);
      })
    : deduplicatedLeads.primaryLeads.filter(l => {
        if (funnelLeadIds && !funnelLeadIds.has(l.id)) return false;
        const parentMatchesSearch = matchesSearch(l);
        const childMatches = matchingChildIds.has(l.id);
        return (parentMatchesSearch || childMatches) && matchesOtherFilters(l);
      });

  // When searching, matching children are already surfaced as top-level rows above.
  const filteredChildren = searchActive ? [] : deduplicatedLeads.allChildren;

  // Stats for admin
  const repStats = (isAdmin || isDataAdmin) ? salesReps.map(rep => ({
    ...rep,
    count: leads.filter(l => l.assigned_to_email === rep.email).length,
  })) : [];

  if (!currentUser) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Leads</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filtered.length} {isAdmin ? 'total' : 'assigned'} leads
          </p>
          {filtered.length > 0 && filtered[0].lead_number && (
            <p className="text-xs text-muted-foreground mt-1">
              Lead numbers: #{filtered[0].lead_number} - #{filtered[filtered.length - 1].lead_number}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex bg-muted rounded-lg p-1 gap-1">
            <button
              onClick={() => setActiveView('leads')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeView === 'leads' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" /> Leads
            </button>
            <button
              onClick={() => setActiveView('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeView === 'calendar' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" /> Calendar
            </button>
            <button
              onClick={() => setActiveView('analytics')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeView === 'analytics' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" /> Analytics
            </button>
            {isAdmin && (
              <button
                onClick={() => setActiveView('regions')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  activeView === 'regions' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" /> Regions
              </button>
            )}
          </div>
          {isAdmin && (
            <Button variant="outline" onClick={() => setShowImport(true)} className="gap-2">
              <Upload className="w-4 h-4" /> Import CSV
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => exportLeadsToExcel(filtered, {
              filterLabel: [statusFilter !== 'All' ? `Status: ${statusFilter}` : null, renoFilter !== 'all' ? `Type: ${renoFilter}` : null, repFilter !== 'all' ? `Rep: ${repFilter}` : null, regionFilter !== 'all' ? `Region: ${regionFilter}` : null].filter(Boolean).join(' · ') || 'All leads',
            })}
            disabled={filtered.length === 0}
            className="gap-2"
          >
            <FileDown className="w-4 h-4" /> Export Excel
          </Button>
          <Button variant="outline" onClick={() => setShowNewQuoteDialog(true)} className="gap-2">
            <FileText className="w-4 h-4" /> Create Quote
          </Button>
          <Button onClick={openCreate} className="gap-2 shadow-lg shadow-primary/20">
            <Plus className="w-4 h-4" /> Add Lead
          </Button>
        </div>
      </div>

      {/* Funnel filter banner (from ERP & POS tab) */}
      {funnelLabel && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary/10 border border-primary/20">
          <Filter className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium text-primary">Funnel filter: {funnelLabel}</span>
          <button
            onClick={() => setSearchParams(params => { params.delete('funnel'); return params; }, { replace: true })}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground underline"
          >
            Clear
          </button>
        </div>
      )}

      {/* Global Filters — applied to all views */}
      <LeadsGlobalFilters
        search={search} setSearch={setSearch}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter}
        renoFilter={renoFilter} setRenoFilter={setRenoFilter}
        repFilter={repFilter} setRepFilter={setRepFilter}
        regionFilter={regionFilter} setRegionFilter={setRegionFilter}
        dateFrom={dateFrom} setDateFrom={setDateFrom}
        dateTo={dateTo} setDateTo={setDateTo}
        staleOnly={staleOnly} setStaleOnly={setStaleOnly}
        leadTypeFilter={leadTypeFilter} setLeadTypeFilter={setLeadTypeFilter}
        renovationTypes={RENOVATION_TYPES}
        leadTypes={LEAD_TYPES}
        repOptions={repOptions}
        showAdminFilters={isAdmin || isDataAdmin}
        filteredCount={filtered.length}
      />

      {/* Analytics View */}
      {activeView === 'analytics' && (
        <LeadsAnalytics leads={filtered} salesReps={salesReps} isAdmin={isAdmin || isDataAdmin} showRepPerformance={isAdmin} />
      )}

      {/* Regions View */}
      {activeView === 'regions' && isAdmin && (
        <RegionDashboard leads={filtered} quotes={allQuotes} salesReps={salesReps} />
      )}

      {/* Calendar View */}
      {activeView === 'calendar' && (
        <FollowUpCalendar
          currentUser={currentUser}
          leads={filtered}
          onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
        />
      )}

      {activeView === 'leads' && <>
      {/* Backfill: existing leads missing city / postal code */}
      <MissingLocationBackfill
        leads={leads}
        onUpdated={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
      />

      {/* Action items & stale-lead alerts — side by side so they don't stack and split the table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6 items-start">
        {!isDataAdmin && (
          <UpcomingActivities
            currentUser={currentUser}
            leads={filtered}
            isAdmin={isAdmin}
            onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
          />
        )}
        <div className={isDataAdmin ? 'lg:col-span-2' : ''}>
          <NonactionedLeadsBanner
            leads={filtered}
            leadActivities={allLeadActivities}
            onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
          />
        </div>
      </div>

      {/* Leads Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No leads found</p>
        </Card>
      ) : (
        <LeadsTable
          leads={filtered}
          allChildren={filteredChildren}
          allQuotes={allQuotes}
          allReports={allReports}
          allMaterialOrders={allMaterialOrders}
          onlineOrderDateByQuote={onlineOrderDateByQuote}
          isAdmin={isAdmin || isDataAdmin}
          onOpen={lead => setSelectedLeadId(lead?.id || null)}
          onOpenTab={(lead, tab) => { setSelectedLeadInitialTab(tab || 'overview'); setSelectedLeadId(lead?.id || null); }}
          onEdit={openEdit}
          onDelete={id => setDeleteTarget(id)}
          onBulkDelete={ids => setBulkDeleteTarget(ids)}
          onQuickEmail={handleQuickEmail}
          onQuickLogCall={handleQuickLogCall}
          onQuickCreateQuote={handleQuickCreateQuote}
          onQuickMoveToSold={handleQuickMoveToSold}
          autoExpandIds={matchingChildIds}
        />
      )}

      </> }

      {/* Bulk Import Dialog */}
      {isAdmin && (
        <BulkImportDialog
          open={showImport}
          onClose={() => setShowImport(false)}
          existingLeads={leads}
          salesReps={salesReps}
          stores={stores}
          onImportComplete={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
        />
      )}

      {/* Lead Detail Dialog */}
      <LeadDetailDialog
        lead={selectedLead}
        open={!!selectedLead}
        onClose={() => { setSelectedLeadId(null); setSelectedLeadInitialTab('overview'); }}
        currentUser={currentUser}
        onLeadUpdate={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
        allLeads={leads}
        initialTab={selectedLeadInitialTab}
      />

      {/* Delete Lead Confirmation */}
      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete this lead?"
        description="This will permanently remove the lead and all quotes tied to it, and cannot be undone. Are you sure?"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          deleteMutation.mutate(deleteTarget);
          setDeleteTarget(null);
        }}
      />

      {/* Bulk Delete Confirmation */}
      <ConfirmDeleteDialog
        open={!!bulkDeleteTarget}
        title={`Delete ${bulkDeleteTarget?.length || 0} lead${(bulkDeleteTarget?.length || 0) !== 1 ? 's' : ''}?`}
        description={`This will permanently remove ${bulkDeleteTarget?.length || 0} lead${(bulkDeleteTarget?.length || 0) !== 1 ? 's' : ''} and all quotes tied to them, and cannot be undone. Are you sure?`}
        onCancel={() => setBulkDeleteTarget(null)}
        onConfirm={() => {
          (bulkDeleteTarget || []).forEach(id => deleteMutation.mutate(id));
          setBulkDeleteTarget(null);
        }}
      />

      {/* New Quote Dialog */}
      <NewQuoteDialog open={showNewQuoteDialog} onOpenChange={setShowNewQuoteDialog} />

      {/* Site Visit Time Window Dialog (Add/Edit Lead) */}
      <SiteVisitTimeWindowDialog
        open={showSiteVisitTimePrompt}
        date={form.site_visit_date}
        initialWindow={form.site_visit_time_window}
        initialStart={form.site_visit_start_time}
        initialEnd={form.site_visit_end_time}
        onClose={() => setShowSiteVisitTimePrompt(false)}
        onConfirm={({ site_visit_time_window, site_visit_start_time, site_visit_end_time }) => {
          setForm(p => ({ ...p, site_visit_time_window, site_visit_start_time, site_visit_end_time }));
          setShowSiteVisitTimePrompt(false);
        }}
      />

      {/* Quote Created Prompt Dialog */}
      <Dialog open={!!quotePrompt} onOpenChange={() => setQuotePrompt(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Hammer className="w-5 h-5 text-primary" />
              Quote Created!
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            A quote has been auto-created for this lead. What would you like to do next?
          </p>
          <div className="flex flex-col gap-3 mt-2">
            <Link to={`/quote/${quotePrompt?.quoteId}`} onClick={() => setQuotePrompt(null)}>
              <Button className="w-full gap-2">
                <Hammer className="w-4 h-4" /> Build Quote
              </Button>
            </Link>
            <Link to={`/quote/${quotePrompt?.quoteId}?loadTemplate=true`} onClick={() => setQuotePrompt(null)}>
              <Button variant="outline" className="w-full gap-2">
                <FileText className="w-4 h-4" /> Load from Template
              </Button>
            </Link>
            <Button variant="ghost" className="w-full" onClick={() => setQuotePrompt(null)}>
              Maybe Later
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              {editingLead ? 'Edit Lead' : 'Add Lead'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">

              <div className="col-span-2">
                <Label>Customer Name *</Label>
                <Input value={form.customer_name} onChange={e => { setDuplicateWarning(null); setForm(p => ({ ...p, customer_name: e.target.value })); }} placeholder="Full name" />
              </div>
              <div>
                <Label>Lead ID *</Label>
                {isPrivateLead ? (
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Auto-generated"
                      value={privateLeadNumber || generatePrivateLeadNumber()}
                      disabled
                      className="bg-muted/50 font-mono"
                    />
                  </div>
                ) : (
                  <Input value={form.booking_id} onChange={e => setForm(p => ({ ...p, booking_id: e.target.value }))} placeholder="e.g. 701697076" />
                )}
              </div>
              <div>
                <Label>Service Name</Label>
                <Input value={form.project_type} onChange={e => setForm(p => ({ ...p, project_type: e.target.value }))} placeholder="e.g. Supply & Install" />
              </div>
              <div>
                <Label>Email *</Label>
                <Input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
              </div>
              <div className="col-span-2">
                <Label>Address *</Label>
                <AddressAutocompleteInput
                  value={form.address}
                  onChange={(v) => { setDuplicateWarning(null); setForm(p => ({ ...p, address: v })); }}
                  onSelect={(s) => { setDuplicateWarning(null); setForm(p => ({ ...p, address: s.label, city: s.city || p.city, postal_code: s.postcode || p.postal_code })); }}
                  placeholder="Full address"
                  inputClassName="h-9 text-sm pl-8 pr-8 w-full"
                />
              </div>
              <div>
                <Label>City *</Label>
                <Input value={form.city} onChange={e => setForm(p => ({ ...p, city: e.target.value }))} placeholder="City" />
              </div>
              <div>
                <Label>Postal Code *</Label>
                <Input value={form.postal_code} onChange={e => setForm(p => ({ ...p, postal_code: e.target.value.toUpperCase() }))} placeholder="A1A 1A1" />
              </div>
              <div>
                <Label>Lead Type *</Label>
                <Select
                  value={form.lead_type || ''}
                  onValueChange={v => {
                    const renoOptions = renovationTypesForLeadType(v);
                    setForm(p => ({
                      ...p,
                      lead_type: v,
                      renovation_type: renoOptions.includes(p.renovation_type) ? p.renovation_type : '',
                    }));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select lead type" /></SelectTrigger>
                  <SelectContent>
                    {LEAD_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Renovation Type</Label>
                <Select value={form.renovation_type} onValueChange={handleRenoTypeChange}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {(form.lead_type ? renovationTypesForLeadType(form.lead_type) : RENOVATION_TYPES).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Source</Label>
                <Select value={form.source} onValueChange={v => setForm(p => ({ ...p, source: v }))}>
                  <SelectTrigger><SelectValue placeholder="Lead source" /></SelectTrigger>
                  <SelectContent>
                    {SOURCES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Region</Label>
                <Select value={form.region} onValueChange={handleRegionChange}>
                  <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                  <SelectContent>
                    {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Store {!isPrivateLead && '*'}</Label>
                <Combobox
                  value={form.store_number}
                  onValueChange={handleStoreChange}
                  options={stores.map(s => ({ value: s.store_number, label: `${s.store_number} – ${s.store_name}` }))}
                  placeholder="Select store"
                  searchPlaceholder="Search store number or name…"
                  emptyText="No store found."
                />
              </div>
              <div>
                <Label>Assign To (auto)</Label>
                <Combobox
                  value={form.assigned_to_email}
                  onValueChange={v => {
                    const rep = assignableUsers.find(r => r.email === v);
                    setForm(p => ({ ...p, assigned_to_email: v, assigned_to_name: rep?.full_name || '' }));
                  }}
                  options={assignableUsers.map(r => ({ value: r.email, label: r.full_name || r.email }))}
                  placeholder="Sales rep"
                  searchPlaceholder="Search rep name or email…"
                  emptyText="No rep found."
                />
                {form.assigned_to_email && (
                  <p className="text-xs text-muted-foreground mt-1">Auto-assigned based on region</p>
                )}
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEAD_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Site Visit Date</Label>
                <Input
                  type="date"
                  value={form.site_visit_date}
                  onChange={e => {
                    const d = e.target.value;
                    setForm(p => ({ ...p, site_visit_date: d, ...(d ? {} : { site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '' }) }));
                    if (d) setShowSiteVisitTimePrompt(true);
                  }}
                />
                {form.site_visit_date && !editingLead && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <Hammer className="w-3 h-3" /> A quote will be auto-created for this lead
                  </p>
                )}
                {form.site_visit_time_window && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Time: {formatSiteVisitWindow(form.site_visit_time_window, form.site_visit_start_time, form.site_visit_end_time)}{' '}
                    <button type="button" onClick={() => setShowSiteVisitTimePrompt(true)} className="text-primary hover:underline">edit</button>
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <Label>Notes</Label>
                <textarea
                  className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 min-h-[100px] resize-y"
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder="Additional notes..."
                />
              </div>
              {!editingLead && (
                <div className="col-span-2 flex items-center gap-2 pt-2">
                  <Switch
                    checked={isPrivateLead}
                    onCheckedChange={(val) => {
                      setIsPrivateLead(val);
                      setPrivateLeadNumber(val ? generatePrivateLeadNumber() : '');
                    }}
                    id="private-lead-toggle"
                  />
                  <label htmlFor="private-lead-toggle" className="text-sm font-medium cursor-pointer">
                    Private Lead (auto-generate Lead ID#)
                  </label>
                </div>
              )}
            </div>
          </div>
          {duplicateWarning && (
            <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
              <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-red-700">Duplicate lead detected</p>
                <p className="text-red-600 text-xs mt-0.5">
                  A lead for <strong>{duplicateWarning.customer_name}</strong> already exists (Lead ID: {duplicateWarning.booking_id}, Status: {duplicateWarning.status}). Please create a new quote under the existing lead instead.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.customer_name.trim() || (!isPrivateLead && !form.booking_id.trim()) || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || !form.lead_type || (!isPrivateLead && !form.store_number) || !!duplicateWarning || createMutation.isPending || updateMutation.isPending}>
              {editingLead ? 'Save Changes' : 'Add Lead'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}