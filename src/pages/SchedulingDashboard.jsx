import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Search, CalendarClock, ChevronDown, ChevronRight,
  Zap, Droplets, Wind, X, CheckCircle2, Clock, CalendarCheck,
  CalendarDays, Filter, LayoutList, Calendar,
  Package, ShoppingCart, TrendingUp, ArrowRight, Boxes, ExternalLink, Eye, AlertTriangle,
  HardHat, Pencil, Save, Wrench, User, MapPin, MessageSquare, BadgeCheck
} from 'lucide-react';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import TradeCalendarView from '@/components/scheduling/TradeCalendarView';
import { toast } from 'sonner';
import { format } from 'date-fns';
import ScopePanel from '@/components/quote/ScopePanel';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import SendScopeDialog from '@/components/quote/SendScopeDialog';
import StatusPill from '@/components/StatusPill';
import { getScopeDesc, getItemTrade } from '@/lib/getScopeDesc';
import SchedulingReadinessBadge from '@/components/scheduling/SchedulingReadinessBadge';
import GanttChart from '@/components/scheduling/GanttChart';
import UnifiedScopeMaterialsView from '@/components/scheduling/UnifiedScopeMaterialsView';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';
import SchedulingDataGrid from '@/components/scheduling/SchedulingDataGrid';
import ScopeSlidePanel from '@/components/scheduling/ScopeSlidePanel';
import DailyActivityOverview from '@/components/scheduling/DailyActivityOverview';
import DailyBriefingOverview from '@/components/scheduling/DailyBriefingOverview';
import MaterialsStatusPanel from '@/components/scheduling/MaterialsStatusPanel';
import ArrivedMaterialsReport from '@/pages/ArrivedMaterialsReport';
import ProjectTimeline from '@/components/scheduling/ProjectTimeline';
import SchedulingChecklist from '@/components/scheduling/SchedulingChecklist';
import SchedulingFilterBar from '@/components/scheduling/SchedulingFilterBar';
import CascadingFilterBar from '@/components/scheduling/CascadingFilterBar';
import ConflictsSummaryPanel from '@/components/scheduling/ConflictsSummaryPanel';
import { sortQuotesByMode } from '@/lib/quoteSortOptions';
import { computeP1VerifiedMap } from '@/lib/p1Verified';
import { computeArchivedSet } from '@/lib/jobArchived';
import {
  STAGE_VALUES, START_WEEK_OPTIONS, SCHED_STATUS_VALUES,
  getProjectStage, matchesStartWeek, getTerritory, getAssignedContractors,
  hasSchedulingConflict, hasUnassignedTrades, getSchedulingStatus,
} from '@/lib/schedulingCascade';

const CATEGORY_CONFIG = {
  Plumbing:   { icon: Droplets, color: 'bg-blue-50 text-blue-700 border-blue-200' },
  Electrical: { icon: Zap,      color: 'bg-amber-50 text-amber-700 border-amber-200' },
  HVAC:       { icon: Wind,     color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Custom:     { icon: Wrench,   color: 'bg-purple-50 text-purple-700 border-purple-200' },
};

function ScopeSection({ quoteId, onItemsUpdated }) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [saving, setSaving] = useState(false);

  const { data: items = [], refetch } = useQuery({
    queryKey: ['scope-section-items', quoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quoteId }),
    enabled: open,
    staleTime: 30000,
  });

  const grouped = items.reduce((acc, item) => {
    const cat = item.category || 'Custom';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditValues({ scope_description: item.scope_description || item.description || '', contractor_notes: item.contractor_notes || '' });
  };
  const cancelEdit = () => { setEditingId(null); setEditValues({}); };
  const saveEdit = async (itemId) => {
    setSaving(true);
    await base44.entities.ServiceLineItem.update(itemId, editValues);
    setSaving(false); setEditingId(null); setEditValues({});
    refetch();
    if (onItemsUpdated) onItemsUpdated();
    toast.success('Scope details saved');
  };

  return (
    <div className="border-t pt-3">
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-full text-left">
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Wrench className="w-3.5 h-3.5" />
        Scope Details ({items.length} item{items.length !== 1 ? 's' : ''})
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {Object.entries(grouped).map(([category, catItems]) => {
            const config = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.Custom;
            const Icon = config.icon;
            return (
              <div key={category}>
                <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border mb-2 ${config.color}`}>
                  <Icon className="w-3 h-3" />{category}
                </div>
                <ul className="space-y-2 pl-1">
                  {catItems.map(item => (
                    <li key={item.id} className="text-xs bg-muted/40 rounded-lg p-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-foreground">{item.line_item_name}</span>
                        {editingId !== item.id && (
                          <button onClick={() => startEdit(item)} className="shrink-0 text-muted-foreground hover:text-foreground transition-colors" title="Edit scope">
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {editingId === item.id ? (
                        <div className="mt-2 space-y-2">
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Scope Description</label>
                            <textarea className="w-full px-2 py-1.5 rounded-md border border-input bg-background text-xs resize-none focus:outline-none focus:ring-1 focus:ring-ring" rows={3} value={editValues.scope_description} onChange={e => setEditValues(v => ({ ...v, scope_description: e.target.value }))} placeholder="Describe the scope of work..." />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Contractor Notes</label>
                            <textarea className="w-full px-2 py-1.5 rounded-md border border-input bg-background text-xs resize-none focus:outline-none focus:ring-1 focus:ring-ring" rows={2} value={editValues.contractor_notes} onChange={e => setEditValues(v => ({ ...v, contractor_notes: e.target.value }))} placeholder="Special instructions..." />
                          </div>
                          <div className="flex gap-1.5 justify-end">
                            <button onClick={cancelEdit} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded border"><X className="w-3 h-3" /> Cancel</button>
                            <button onClick={() => saveEdit(item.id)} disabled={saving} className="flex items-center gap-1 text-xs bg-primary text-primary-foreground px-2 py-1 rounded hover:bg-primary/90 disabled:opacity-50"><Save className="w-3 h-3" /> Save</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {(() => { const trade = getItemTrade(item); const desc = getScopeDesc(item, trade); return desc ? <p className="text-muted-foreground mt-0.5 leading-relaxed">{desc}</p> : null; })()}
                          {item.contractor_notes && <p className="mt-1 text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 leading-relaxed">📝 {item.contractor_notes}</p>}
                          {item.assigned_scopes?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {item.assigned_scopes.map(scope => <span key={scope} className="px-1.5 py-0.5 bg-muted rounded text-xs text-muted-foreground">{scope}</span>)}
                            </div>
                          )}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Materials Pulse Tab ───────────────────────────────────────────────────────
function MaterialsPulseTab({ quotes, quoteReports, materialLineItems, materialOrders }) {
  const now = new Date();

  const payment1VerifiedByQuote = useMemo(() => {
    const map = {};
    // Add-on payment verification lives as addon_payment_verified on the PARENT
    // quote's QuoteReport, so propagate the parent's verified state to its child
    // add-on quotes for both the P1 badge and the P1 Verified filter.
    const addonsByParent = {};
    quotes.forEach(q => {
      if (q.parent_quote_id) {
        (addonsByParent[q.parent_quote_id] ||= []).push(q.id);
      }
    });
    quoteReports.forEach(r => {
      if (!r.quote_id) return;
      // If any report for this quote has P1 verified, mark it verified
      if (r.payment_1_verified) map[r.quote_id] = true;
      else if (!(r.quote_id in map)) map[r.quote_id] = false;
      // Parent's P1 or add-on payment verification covers its add-on children
      if ((r.payment_1_verified || r.addon_payment_verified) && addonsByParent[r.quote_id]) {
        addonsByParent[r.quote_id].forEach(cid => { map[cid] = true; });
      }
    });
    return map;
  }, [quoteReports, quotes]);

  const soldQuotes = useMemo(() => quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'), [quotes]);

  const materialEtaByQuote = useMemo(() => {
    const map = {};
    materialLineItems.forEach(item => {
      if (!item.quote_id || item.source !== 'Online') return;
      if (!map[item.quote_id]) map[item.quote_id] = { total: 0, withEta: 0, delivered: 0 };
      map[item.quote_id].total++;
      if (item.eta) map[item.quote_id].withEta++;
      if (item.online_order_status === 'Delivered') map[item.quote_id].delivered++;
    });
    return map;
  }, [materialLineItems]);

  const withOnlineMaterials = soldQuotes.filter(q => materialEtaByQuote[q.id]?.total > 0);
  const missingEta = withOnlineMaterials.filter(q => {
    const m = materialEtaByQuote[q.id];
    return m && m.withEta < m.total;
  });
  const allEtaReady = withOnlineMaterials.filter(q => {
    const m = materialEtaByQuote[q.id];
    return m && m.withEta === m.total && m.delivered < m.total;
  });
  const fullyDelivered = withOnlineMaterials.filter(q => {
    const m = materialEtaByQuote[q.id];
    return m && m.delivered === m.total && m.total > 0;
  });

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-3 mb-8">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-50"><AlertTriangle className="w-5 h-5 text-amber-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Missing ETA</p>
              <p className="text-2xl font-bold">{missingEta.length}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50"><Package className="w-5 h-5 text-blue-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">ETA Confirmed</p>
              <p className="text-2xl font-bold">{allEtaReady.length}</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Fully Delivered</p>
              <p className="text-2xl font-bold">{fullyDelivered.length}</p>
            </div>
          </div>
        </Card>
      </div>

      {missingEta.length > 0 && (
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-amber-700 mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Missing ETA — Action Required
          </h3>
          <div className="space-y-2">
            {missingEta.map(q => {
              const m = materialEtaByQuote[q.id];
              return (
                <Card key={q.id} className="p-4 border-amber-200 bg-amber-50/30">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">{q.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded-full font-medium">{m.withEta}/{m.total} ETAs entered</span>
                      <Link to={`/quote/${q.id}`}>
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open Quote</Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {allEtaReady.length > 0 && (
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-blue-700 mb-3 flex items-center gap-2">
            <Package className="w-4 h-4" /> ETA Confirmed — Awaiting Delivery
          </h3>
          <div className="space-y-2">
            {allEtaReady.map(q => {
              const onlineItems = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta);
              const latestEta = onlineItems.map(m => m.eta).sort().pop();
              return (
                <Card key={q.id} className="p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">{q.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {latestEta && <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full font-medium">Latest ETA: {format(new Date(latestEta + 'T12:00:00'), 'MMM d, yyyy')}</span>}
                      <Link to={`/quote/${q.id}`}>
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open Quote</Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {withOnlineMaterials.length === 0 && (
        <Card className="p-12 text-center">
          <Package className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No online material orders tracked for sold jobs.</p>
        </Card>
      )}
    </div>
  );
}

// ─── Materials Hub Tab (Pulse + Status) ───────────────────────────────────────
function MaterialsHubTab({ quotes, quoteReports, materialLineItems, materialOrders }) {
  const [matSubTab, setMatSubTab] = useState('status');
  return (
    <div>
      <div className="flex gap-1 mb-6 border-b">
        {[
          { id: 'status', label: 'Material Status' },
          { id: 'arrived', label: 'Arrived Materials' },
          { id: 'pulse', label: 'Materials Pulse' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setMatSubTab(t.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-all -mb-px ${
              matSubTab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {matSubTab === 'pulse' && (
        <MaterialsPulseTab
          quotes={quotes}
          quoteReports={quoteReports}
          materialLineItems={materialLineItems}
          materialOrders={materialOrders}
        />
      )}
      {matSubTab === 'status' && <MaterialsStatusPanel />}
      {matSubTab === 'arrived' && <ArrivedMaterialsReport />}
    </div>
  );
}

// ─── Purchasing Quick Links Tab ────────────────────────────────────────────────
function PurchasingTab() {
  const quickLinks = [
    { label: 'Purchasing Dashboard', desc: 'Material orders, POs, and vendor management', path: '/purchasing', icon: ShoppingCart, color: 'bg-blue-50 text-blue-600' },
    { label: 'PO Tracking', desc: 'Track purchase order statuses across projects', path: '/po-tracking', icon: TrendingUp, color: 'bg-purple-50 text-purple-600' },
    { label: 'Materials Status', desc: 'Completion status of material line items', path: '/materials-status', icon: Boxes, color: 'bg-amber-50 text-amber-600' },
    { label: 'Arrived Materials', desc: 'Confirm on-site material arrivals', path: '/arrived-materials', icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-600' },
  ];

  return (
    <div>
      <p className="text-sm text-muted-foreground mb-6">Quick access to purchasing and procurement tools.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {quickLinks.map(link => {
          const Icon = link.icon;
          return (
            <Link key={link.path} to={link.path}>
              <Card className="p-5 hover:shadow-md transition-all cursor-pointer group border hover:border-primary/30">
                <div className="flex items-start gap-4">
                  <div className={`p-2.5 rounded-xl ${link.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm group-hover:text-primary transition-colors">{link.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{link.desc}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors mt-0.5" />
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Hub ─────────────────────────────────────────────────────────────────
export default function SchedulingDashboard() {
  const [hubTab, setHubTab] = useState('scheduling');
  const [search, setSearch] = useState(() => {
    try { return sessionStorage.getItem('schedulingSearch') || ''; } catch { return ''; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('schedulingSearch', search); } catch {}
  }, [search]);
  const [activeDistricts, setActiveDistricts] = useState(null);
  const [showDistrictFilter, setShowDistrictFilter] = useState(true);
  const [statusTab, setStatusTab] = useState(['Sold', 'Sold Paid in Full']);
  const [actionFilter, setActionFilter] = useState('all');
  const [viewTab, setViewTab] = useState('list');
  const [addOnFilter, setAddOnFilter] = useState(false);
  const [p1VerifiedFilter, setP1VerifiedFilter] = useState(false);
  const [generalLabourSendQuote, setGeneralLabourSendQuote] = useState(null);
  const [detailQuote, setDetailQuote] = useState(null);
  const [detailAutoSchedule, setDetailAutoSchedule] = useState(false);
  const [scopePanelQuote, setScopePanelQuote] = useState(null);
  const [scopePanelAutoSchedule, setScopePanelAutoSchedule] = useState(false);
  const [sortMode, setSortMode] = useState('start_asc');

  // Cascading filters (Project Stage → Start Week → Territory → Additional).
  // Defaults per spec: Tentative stage, "Within the Next 6 Weeks" start window,
  // all territories. Each selected filter narrows the available options for the
  // filters to its right.
  const [cascadeStage, setCascadeStage] = useState('all');
  const [cascadeStartWeek, setCascadeStartWeek] = useState('next_6_weeks');
  const [cascadeTerritory, setCascadeTerritory] = useState('all');
  const [cascadePm, setCascadePm] = useState('all');
  const [cascadeContractor, setCascadeContractor] = useState('all');
  const [cascadeConsultant, setCascadeConsultant] = useState('all');
  const [cascadeProjectType, setCascadeProjectType] = useState('all');
  const [cascadeSchedStatus, setCascadeSchedStatus] = useState('all');
  const [cascadeConflictsOnly, setCascadeConflictsOnly] = useState(false);
  const [cascadeUnassignedTradesOnly, setCascadeUnassignedTradesOnly] = useState(false);
  const resetCascade = () => {
    setCascadeStage('all');
    setCascadeStartWeek('next_6_weeks');
    setCascadeTerritory('all');
    setCascadePm('all');
    setCascadeContractor('all');
    setCascadeConsultant('all');
    setCascadeProjectType('all');
    setCascadeSchedStatus('all');
    setCascadeConflictsOnly(false);
    setCascadeUnassignedTradesOnly(false);
  };

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditScopes = user?.role === 'admin' || user?.role === 'scheduling' || user?.role === 'data_admin';
  const isScheduling = user?.role === 'scheduling' || user?.role === 'data_admin';
  const isProjectManager = user?.role === 'project_manager';
  const assignedDistricts = user?.assigned_districts || [];
  const { openComments } = useCommentSidebar();

  useEffect(() => {
    if (user && isScheduling) setStatusTab(['Sold', 'Sold Paid in Full']);
  }, [user]);

  // Auto-select all the scheduling user's assigned districts on load so every
  // district chip is active and the panel is open by default.
  useEffect(() => {
    if (isScheduling && assignedDistricts.length > 0 && !activeDistricts) {
      setActiveDistricts(new Set(assignedDistricts));
    }
  }, [isScheduling, assignedDistricts, activeDistricts]);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['scheduling-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'] } }, '-updated_date', 2000),
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  // Stagger the dependent reads so they don't all fire in the same tick once
  // quotes arrive — a burst of 3-4 simultaneous large reads was the main trigger
  // for "Rate limit exceeded" (429) retries, which add seconds of backoff.
  const [fetchStage, setFetchStage] = useState(0);
  useEffect(() => {
    if (quotes.length > 0 && fetchStage === 0) {
      setFetchStage(1);
      const t1 = setTimeout(() => setFetchStage(2), 350);
      const t2 = setTimeout(() => setFetchStage(3), 700);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
  }, [quotes.length, fetchStage]);

  const servicesByQuote = {};

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['scheduling-quote-reports', 'v2-3000'],
    queryFn: () => base44.entities.QuoteReport.list(null, 3000),
    // Defer until quotes have loaded so the dashboard's initial mount fires
    // a single read (quotes) instead of three simultaneous ones, which was
    // the main trigger for "Rate limit exceeded" on this page.
    enabled: fetchStage >= 1,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  // P1-verified map (with add-on propagation). Computed before statusQuotes so
  // the dashboard only ever surfaces jobs whose Payment 1 has been verified.
  const payment1VerifiedByQuote = useMemo(
    () => computeP1VerifiedMap(quotes, quoteReports),
    [quotes, quoteReports]
  );

  // Archived set: jobs whose Payment 3 is verified OR status is "Sold Paid in
  // Full" (add-ons inherit their parent's archived state). Archived jobs are
  // hidden from every active hub tab and surfaced in the dedicated Archived tab.
  const archivedSet = useMemo(
    () => computeArchivedSet(quotes, quoteReports),
    [quotes, quoteReports]
  );

  // All sold jobs are surfaced in the Scheduling Hub (P1 verification is no
  // longer a hard gate — the P1-verified map is still computed and surfaced as
  // a badge/column, but unverified jobs remain visible). Archived (P3-verified
  // / Sold Paid in Full) jobs are excluded from the active lists.
  const statusQuotes = useMemo(() => {
    const matching = quotes.filter(q =>
      (Array.isArray(statusTab) ? statusTab.includes(q.status) : q.status === statusTab)
    );
    return matching.filter(q => !archivedSet.has(q.id));
  }, [quotes, statusTab, archivedSet]);

  // Archived jobs for the Archived hub tab (Sold / Sold Paid in Full that are
  // archived). Kept separate so the active pipeline never carries them.
  const archivedQuotes = useMemo(
    () => quotes.filter(q => archivedSet.has(q.id) && (q.status === 'Sold' || q.status === 'Sold Paid in Full')),
    [quotes, archivedSet]
  );

  const isActioned = (q) => {
    if (q.status === 'Sold Paid in Full') return true;
    const r = quoteReports.find(r => r.quote_id === q.id);
    if (r?.payment_3_verified) return true;
    const dates = q.trade_start_dates || {};
    const vals = Object.values(dates).filter(v => v);
    return vals.length > 0;
  };

  const isCompleted = (q) => {
    const r = quoteReports.find(r => r.quote_id === q.id);
    return !!(r?.payment_3_verified || q.status === 'Sold Paid in Full');
  };

  // KPIs and briefing notifications for scheduling users are scoped to their
  // selected districts (non-scheduling users have no activeDistricts → all jobs).
  const districtScoped = useMemo(() => {
    if (!activeDistricts || activeDistricts.size === 0) return statusQuotes;
    return statusQuotes.filter(q => activeDistricts.has(q.district));
  }, [statusQuotes, activeDistricts]);

  const addOnCount = districtScoped.filter(q => !!q.parent_quote_id).length;
  const p1VerifiedCount = districtScoped.filter(q => payment1VerifiedByQuote[q.id] === true).length;

  const visibleByView = districtScoped;
  const needsActionCount = visibleByView.filter(q => !isActioned(q)).length;
  const actionedCount = visibleByView.filter(q => isActioned(q) && !isCompleted(q)).length;
  const completedCount = visibleByView.filter(q => isCompleted(q)).length;
  // Jobs flagged ready for scheduling but not yet scheduled
  const isReadyToSchedule = (q) => {
    if (!q.scheduling_ready) return false;
    const dates = Object.values(q.trade_start_dates || {}).filter(v => v);
    return dates.length === 0; // already-scheduled jobs leave the queue
  };
  const readyToScheduleCount = visibleByView.filter(q => isReadyToSchedule(q)).length;

  const now = new Date();
  const filtered = statusQuotes.filter(q => {
    const sl = search.toLowerCase();
    const matchSearch = !search ||
      q.customer_name?.toLowerCase().includes(sl) ||
      q.quote_number?.toLowerCase().includes(sl) ||
      q.renovation_type?.toLowerCase().includes(sl) ||
      q.customer_address?.toLowerCase().includes(sl) ||
      q.project_manager_name?.toLowerCase().includes(sl) ||
      (getAssignedContractors(q).some(c => c.toLowerCase().includes(sl)));
    const matchAction = actionFilter === 'all' ? true
      : actionFilter === 'needs_action' ? !isActioned(q)
      : actionFilter === 'actioned' ? (isActioned(q) && !isCompleted(q))
      : actionFilter === 'ready_to_schedule' ? isReadyToSchedule(q)
      : isCompleted(q);
    const matchAssigned = !activeDistricts || activeDistricts.size === 0 || activeDistricts.has(q.district);
    const matchAddOn = !addOnFilter || !!q.parent_quote_id;
    const matchP1 = !p1VerifiedFilter || payment1VerifiedByQuote[q.id] === true;
    return matchSearch && matchAction && matchAssigned && matchAddOn && matchP1;
  });

  // Apply the selected row sort. The grid's column-header click-sort still
  // refines on top of this default ordering.
  const sortedFiltered = useMemo(() => sortQuotesByMode(filtered, sortMode), [filtered, sortMode]);

  // ── Cascading filters (Stage → Start Week → Territory → Additional) ──
  // The cascade narrows the existing-filtered set. Each level's available
  // options (and their counts) are derived from the set that survived the
  // previous level, so empty buckets are hidden and counts reflect what's
  // actually visible.
  const completedSet = useMemo(() => {
    const s = new Set();
    quotes.forEach(q => { if (isCompleted(q)) s.add(q.id); });
    return s;
  }, [quotes, quoteReports]);

  const stageCounts = useMemo(() => {
    const counts = Object.fromEntries(STAGE_VALUES.map(s => [s, 0]));
    filtered.forEach(q => { const st = getProjectStage(q, completedSet); if (counts[st] !== undefined) counts[st]++; });
    return counts;
  }, [filtered, completedSet]);
  const cascadeStageOptions = useMemo(() => [
    { value: 'all', label: 'All Stages', count: filtered.length },
    ...STAGE_VALUES.map(s => ({ value: s, label: s, count: stageCounts[s] || 0 })),
  ], [stageCounts, filtered.length]);

  const afterStage = useMemo(() =>
    cascadeStage === 'all' ? filtered : filtered.filter(q => getProjectStage(q, completedSet) === cascadeStage),
  [filtered, cascadeStage, completedSet]);

  const startWeekCounts = useMemo(() => {
    const counts = {};
    START_WEEK_OPTIONS.forEach(o => { if (o.value !== 'all') counts[o.value] = 0; });
    afterStage.forEach(q => {
      START_WEEK_OPTIONS.forEach(o => {
        if (o.value !== 'all' && matchesStartWeek(q, o.value)) counts[o.value]++;
      });
    });
    return counts;
  }, [afterStage]);
  const cascadeStartWeekOptions = useMemo(() => START_WEEK_OPTIONS.map(o => ({
    value: o.value, label: o.label,
    count: o.value === 'all' ? afterStage.length : (startWeekCounts[o.value] || 0),
  })), [startWeekCounts, afterStage.length]);

  const afterStartWeek = useMemo(() =>
    cascadeStartWeek === 'all' ? afterStage : afterStage.filter(q => matchesStartWeek(q, cascadeStartWeek)),
  [afterStage, cascadeStartWeek]);

  const territoryCounts = useMemo(() => {
    const counts = {};
    afterStartWeek.forEach(q => { const t = getTerritory(q); counts[t] = (counts[t] || 0) + 1; });
    return counts;
  }, [afterStartWeek]);
  const cascadeTerritoryOptions = useMemo(() => [
    { value: 'all', label: 'All Territories', count: afterStartWeek.length },
    ...Object.entries(territoryCounts)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value === 'unassigned' ? 'Unassigned Territory' : value, count })),
  ], [territoryCounts, afterStartWeek.length]);

  const afterTerritory = useMemo(() =>
    cascadeTerritory === 'all' ? afterStartWeek : afterStartWeek.filter(q => getTerritory(q) === cascadeTerritory),
  [afterStartWeek, cascadeTerritory]);

  const pmCounts = useMemo(() => {
    const counts = {};
    afterTerritory.forEach(q => { const v = q.project_manager_name || 'unassigned'; counts[v] = (counts[v] || 0) + 1; });
    return counts;
  }, [afterTerritory]);
  const cascadePmOptions = useMemo(() => [
    { value: 'all', label: 'All Project Managers', count: afterTerritory.length },
    ...Object.entries(pmCounts).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value === 'unassigned' ? 'Unassigned PM' : value, count })),
  ], [pmCounts, afterTerritory.length]);

  const contractorCounts = useMemo(() => {
    const counts = {};
    afterTerritory.forEach(q => getAssignedContractors(q).forEach(c => { counts[c] = (counts[c] || 0) + 1; }));
    return counts;
  }, [afterTerritory]);
  const cascadeContractorOptions = useMemo(() => [
    { value: 'all', label: 'All Contractors', count: afterTerritory.length },
    ...Object.entries(contractorCounts).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value, count })),
  ], [contractorCounts, afterTerritory.length]);

  const consultantCounts = useMemo(() => {
    const counts = {};
    afterTerritory.forEach(q => { const v = q.sales_rep_name || 'unassigned'; counts[v] = (counts[v] || 0) + 1; });
    return counts;
  }, [afterTerritory]);
  const cascadeConsultantOptions = useMemo(() => [
    { value: 'all', label: 'All Consultants', count: afterTerritory.length },
    ...Object.entries(consultantCounts).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value === 'unassigned' ? 'Unassigned Consultant' : value, count })),
  ], [consultantCounts, afterTerritory.length]);

  const projectTypeCounts = useMemo(() => {
    const counts = {};
    afterTerritory.forEach(q => { const v = q.renovation_type || 'unassigned'; counts[v] = (counts[v] || 0) + 1; });
    return counts;
  }, [afterTerritory]);
  const cascadeProjectTypeOptions = useMemo(() => [
    { value: 'all', label: 'All Project Types', count: afterTerritory.length },
    ...Object.entries(projectTypeCounts).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value === 'unassigned' ? 'Unassigned Type' : value, count })),
  ], [projectTypeCounts, afterTerritory.length]);

  const schedStatusCounts = useMemo(() => {
    const counts = Object.fromEntries(SCHED_STATUS_VALUES.map(s => [s, 0]));
    afterTerritory.forEach(q => { const s = getSchedulingStatus(q, completedSet); if (counts[s] !== undefined) counts[s]++; });
    return counts;
  }, [afterTerritory, completedSet]);
  const cascadeSchedStatusOptions = useMemo(() => [
    { value: 'all', label: 'All Scheduling Statuses', count: afterTerritory.length },
    ...SCHED_STATUS_VALUES.map(s => ({ value: s, label: s, count: schedStatusCounts[s] || 0 })),
  ], [schedStatusCounts, afterTerritory.length]);

  const cascadeFiltered = useMemo(() => afterTerritory.filter(q => {
    if (cascadePm !== 'all' && (q.project_manager_name || 'unassigned') !== cascadePm) return false;
    if (cascadeContractor !== 'all' && !getAssignedContractors(q).includes(cascadeContractor)) return false;
    if (cascadeConsultant !== 'all' && (q.sales_rep_name || 'unassigned') !== cascadeConsultant) return false;
    if (cascadeProjectType !== 'all' && (q.renovation_type || 'unassigned') !== cascadeProjectType) return false;
    if (cascadeSchedStatus !== 'all' && getSchedulingStatus(q, completedSet) !== cascadeSchedStatus) return false;
    if (cascadeConflictsOnly && !hasSchedulingConflict(q)) return false;
    if (cascadeUnassignedTradesOnly && !hasUnassignedTrades(q)) return false;
    return true;
  }), [afterTerritory, cascadePm, cascadeContractor, cascadeConsultant, cascadeProjectType, cascadeSchedStatus, cascadeConflictsOnly, cascadeUnassignedTradesOnly, completedSet]);

  // Final displayed rows = the existing-sorted set narrowed to the cascade
  // matches (preserves the row sort from the existing sort dropdown).
  const cascadeFilteredIds = useMemo(() => new Set(cascadeFiltered.map(q => q.id)), [cascadeFiltered]);
  const finalRows = useMemo(() => sortedFiltered.filter(q => cascadeFilteredIds.has(q.id)), [sortedFiltered, cascadeFilteredIds]);

  const staleQuoteIds = useMemo(() => {
    if (actionFilter !== 'needs_action') return new Set();
    const stale = new Set();
    filtered.forEach(q => {
      if (!isActioned(q) && q.updated_date) {
        const updated = new Date(q.updated_date);
        const hoursSinceUpdate = (now - updated) / (1000 * 60 * 60);
        if (hoursSinceUpdate > 48) stale.add(q.id);
      }
    });
    return stale;
  }, [filtered, actionFilter]);



  const isLoading = loadingQuotes;

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors-scheduling'],
    queryFn: () => base44.entities.Contractor.list(null, 200),
    // Contractors are only used by the list grid + SendScopeDialog;
    // defer fetch until that view is active to avoid an extra simultaneous
    // read on dashboard mount (helps stay under the per-minute read limit).
    enabled: hubTab === 'scheduling' && viewTab === 'list' && quotes.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  // Subcontractors for the General Labour scope-of-work send — pulled from the
  // Subcontractors page (Subcontractor entity). Fetched lazily when the labour
  // scope dialog opens to avoid an extra read on dashboard mount.
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['subcontractors-for-labour-scope'],
    queryFn: () => base44.entities.Subcontractor.list(null, 500),
    enabled: !!generalLabourSendQuote,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const labourContractors = useMemo(() =>
    subcontractors
      .filter(s => s.is_active !== false)
      .map(s => ({
        id: s.id,
        name: s.name,
        email: s.email || s.contacts?.[0]?.email || '',
        trade: s.trade,
      }))
      .filter(c => c.email),
  [subcontractors]);

  const paymentUrgencyByQuote = useMemo(() => {
    const map = {};
    const nowMs = now.getTime();
    quoteReports.forEach(r => {
      if (!r.payment_1_verified || !r.quote_id) return;
      const sentAt = r.payment_1_email_sent_at || r.payment_1_date;
      if (!sentAt) return;
      const days = Math.floor((nowMs - new Date(sentAt).getTime()) / (1000 * 60 * 60 * 24));
      const quote = quotes.find(q => q.id === r.quote_id);
      if (!quote) return;
      const hasStart = quote.trade_start_dates && Object.values(quote.trade_start_dates).some(v => v);
      if (days >= 60 && !hasStart) map[r.quote_id] = { days, label: 'CRITICAL', emoji: '🚨', color: 'bg-red-100 text-red-800 border-red-300' };
      else if (days >= 30 && !hasStart) map[r.quote_id] = { days, label: 'Urgent', emoji: '🔴', color: 'bg-orange-100 text-orange-800 border-orange-300' };
      else if (days >= 5 && !quote.scheduling_notified) map[r.quote_id] = { days, label: 'Overdue', emoji: '⚠️', color: 'bg-amber-100 text-amber-800 border-amber-300' };
    });
    return map;
  }, [quoteReports, quotes]);

  const payment1ByQuote = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { if (r.quote_id && r.payment_1_date) map[r.quote_id] = r.payment_1_date; });
    return map;
  }, [quoteReports]);

  const payment2ByQuote = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { if (r.quote_id && r.payment_2_date && r.payment_2_verified) map[r.quote_id] = r.payment_2_date; });
    return map;
  }, [quoteReports]);

  const contractSignedByQuote = useMemo(() => {
    const map = {};
    quotes.forEach(q => { if (q.id && q.customer_signature_date) map[q.id] = q.customer_signature_date; });
    return map;
  }, [quotes]);

  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['scheduling-material-line-items'],
    queryFn: () => base44.entities.MaterialLineItem.list(null, 2000),
    enabled: fetchStage >= 2,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['scheduling-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list(null, 500),
    enabled: fetchStage >= 3,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const materialEtaByQuote = useMemo(() => {
    const map = {};
    materialLineItems.forEach(item => {
      if (!item.quote_id || item.source !== 'Online') return;
      if (!map[item.quote_id]) map[item.quote_id] = { total: 0, withEta: 0 };
      map[item.quote_id].total++;
      if (item.eta) map[item.quote_id].withEta++;
    });
    return map;
  }, [materialLineItems]);

  const poOrderedByQuote = useMemo(() => {
    const orderDateMap = {};
    materialOrders.forEach(mo => {
      const dates = [mo.finished_vendor_order_date, mo.rough_vendor_order_date].filter(Boolean);
      if (dates.length === 0) return;
      const earliest = dates.sort()[0];
      orderDateMap[mo.id] = earliest;
    });
    const map = {};
    materialLineItems.forEach(item => {
      if (!item.quote_id || !item.material_order_id) return;
      const d = orderDateMap[item.material_order_id];
      if (!d) return;
      if (!map[item.quote_id] || d < map[item.quote_id]) map[item.quote_id] = d;
    });
    return map;
  }, [materialOrders, materialLineItems]);

  const HUB_TABS = [
    { id: 'scheduling', label: 'Scheduling', icon: CalendarClock },
    { id: 'checklist', label: 'Checklist', icon: CheckCircle2 },
    { id: 'timeline', label: 'Timeline', icon: CalendarDays },
    { id: 'materials', label: 'Materials Pulse', icon: Package },
    { id: 'archived', label: 'Archived', icon: CheckCircle2 },
  ];

  // Project Managers get a dedicated dashboard — they don't need the Scheduling tab.
  const visibleTabs = useMemo(
    () => HUB_TABS.filter(tab => !(tab.id === 'scheduling' && isProjectManager)),
    [isProjectManager]
  );
  useEffect(() => {
    if (isProjectManager && hubTab === 'scheduling') setHubTab('checklist');
  }, [isProjectManager, hubTab]);

  return (
    <div>
      {/* Hub Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2.5 rounded-xl bg-teal-500/10">
            <CalendarClock className="w-5 h-5 text-teal-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Operations Hub</h1>
            <p className="text-sm text-muted-foreground">Scheduling · Materials · Purchasing</p>
          </div>
        </div>
      </div>

      {/* Hub Tab Navigation */}
      <div className="flex gap-1 mb-8 border-b">
        {visibleTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setHubTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-all -mb-px ${
                hubTab === tab.id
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

      {/* ── Scheduling Tab ── */}
      {hubTab === 'scheduling' && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{districtScoped.length} project{districtScoped.length !== 1 ? 's' : ''}</p>
          </div>

          {/* Daily Operations Briefing */}
          {!loadingQuotes && quotes.length > 0 && (
            <DailyBriefingOverview
              quotes={districtScoped}
              quoteReports={quoteReports}
              materialLineItems={materialLineItems}
              materialOrders={materialOrders}
              onOpenScope={(q) => { setScopePanelAutoSchedule(false); setScopePanelQuote(q); }}
            />
          )}

          {/* Today's Overview */}
          {!loadingQuotes && quotes.length > 0 && (
            <DailyActivityOverview
              quotes={districtScoped}
              quoteReports={quoteReports}
              materialLineItems={materialLineItems}
              payment1VerifiedByQuote={payment1VerifiedByQuote}
              materialEtaByQuote={materialEtaByQuote}
              onScopeOpen={(q) => { setScopePanelAutoSchedule(false); setScopePanelQuote(q); }}
              onScheduleOpen={(q) => { setScopePanelAutoSchedule(true); setScopePanelQuote(q); }}
              onFilterNeedsAction={() => { setActionFilter('needs_action'); setSearch(''); }}
            />
          )}

          {!loadingQuotes && quotes.length > 0 && (
            <div className="mb-6">
              {/* Unified Filter Bar - Full Width */}
              <Card className="p-3">
                <SchedulingFilterBar
                  viewTab={viewTab} setViewTab={setViewTab}
                  actionFilter={actionFilter} setActionFilter={setActionFilter}
                  counts={{
                    all: visibleByView.length,
                    needsAction: needsActionCount,
                    readyToSchedule: readyToScheduleCount,
                    actioned: actionedCount,
                    completed: completedCount,
                  }}
                  addOnFilter={addOnFilter} setOnAddOnFilter={setAddOnFilter}
                  addOnCount={addOnCount}
                  p1VerifiedFilter={p1VerifiedFilter} setP1VerifiedFilter={setP1VerifiedFilter}
                  p1VerifiedCount={p1VerifiedCount}
                  search={search} setSearch={setSearch}
                  sortMode={sortMode} setSortMode={setSortMode}
                />
              </Card>
            </div>
          )}

          {viewTab === 'gantt' && !loadingQuotes && quotes.length > 0 && (
            <div className="mb-8">
              <div className="bg-card border rounded-xl p-4">
                <GanttChart quotes={quotes.filter(q => q.status === 'Sold' && q.is_active !== false && !archivedSet.has(q.id))} payment1ByQuote={payment1ByQuote} payment2ByQuote={payment2ByQuote} poOrderedByQuote={poOrderedByQuote} contractSignedByQuote={contractSignedByQuote} />
              </div>
            </div>
          )}

          {viewTab === 'calendar' && !loadingQuotes && quotes.length > 0 && (
            <div className="mb-8">
              <div className="bg-card border rounded-xl p-4"><TradeCalendarView quotes={quotes.filter(q => !archivedSet.has(q.id))} /></div>
            </div>
          )}

          {viewTab === 'list' && (
            <>

              {isScheduling && assignedDistricts.length > 0 && (
                <div className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your Districts</p>
                    <Button variant="outline" size="sm" onClick={() => setShowDistrictFilter(!showDistrictFilter)} className="h-7 text-xs gap-1">
                      <Filter className="w-3 h-3" />{showDistrictFilter ? 'Hide' : 'Select'} Districts
                    </Button>
                  </div>
                  {showDistrictFilter && (
                    <Card className="p-3">
                      <div className="flex flex-wrap gap-2">
                        {assignedDistricts.map(d => {
                          const isActive = activeDistricts?.has(d);
                          return (
                            <button key={d} onClick={() => setActiveDistricts(prev => { const next = new Set(prev); if (next.has(d)) { next.delete(d); } else { next.add(d); } return next; })} className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${isActive ? 'bg-teal-500 text-white border-teal-500' : 'bg-card text-muted-foreground border-border hover:border-teal-400'}`}>{d}</button>
                          );
                        })}
                        <button onClick={() => setActiveDistricts(new Set(assignedDistricts))} className="px-3 py-1.5 rounded-full text-sm font-medium border border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary/60 transition-all">Show All</button>
                      </div>
                    </Card>
                  )}
                </div>
              )}

              {!loadingQuotes && quotes.length > 0 && (
                <CascadingFilterBar
                  stageOptions={cascadeStageOptions} stage={cascadeStage} setStage={setCascadeStage}
                  startWeekOptions={cascadeStartWeekOptions} startWeek={cascadeStartWeek} setStartWeek={setCascadeStartWeek}
                  territoryOptions={cascadeTerritoryOptions} territory={cascadeTerritory} setTerritory={setCascadeTerritory}
                  pmOptions={cascadePmOptions} pm={cascadePm} setPm={setCascadePm}
                  contractorOptions={cascadeContractorOptions} contractor={cascadeContractor} setContractor={setCascadeContractor}
                  consultantOptions={cascadeConsultantOptions} consultant={cascadeConsultant} setConsultant={setCascadeConsultant}
                  projectTypeOptions={cascadeProjectTypeOptions} projectType={cascadeProjectType} setProjectType={setCascadeProjectType}
                  schedStatusOptions={cascadeSchedStatusOptions} schedStatus={cascadeSchedStatus} setSchedStatus={setCascadeSchedStatus}
                  conflictsOnly={cascadeConflictsOnly} setConflictsOnly={setCascadeConflictsOnly}
                  unassignedTradesOnly={cascadeUnassignedTradesOnly} setUnassignedTradesOnly={setCascadeUnassignedTradesOnly}
                  matchCount={finalRows.length}
                  onClear={resetCascade}
                />
              )}

              {!loadingQuotes && cascadeConflictsOnly && finalRows.length > 0 && (
                <ConflictsSummaryPanel
                  rows={finalRows}
                  onOpen={(q) => { setDetailAutoSchedule(false); setDetailQuote(q); }}
                />
              )}

              {isLoading ? (
                <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
              ) : finalRows.length === 0 ? (
                <Card className="p-10 text-center">
                  <Filter className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm font-medium text-foreground">No jobs match the selected filters</p>
                  <p className="text-xs text-muted-foreground mt-1">Try widening your filters or clearing them.</p>
                </Card>
              ) : (
                <SchedulingDataGrid
                  rows={finalRows}
                  allQuotes={quotes}
                  paymentUrgencyByQuote={paymentUrgencyByQuote}
                  payment1VerifiedByQuote={payment1VerifiedByQuote}
                  materialEtaByQuote={materialEtaByQuote}
                  materialLineItems={materialLineItems}
                  staleQuoteIds={staleQuoteIds}
                  canEditScopes={canEditScopes}
                  servicesByQuote={servicesByQuote}
                  onCommentOpen={(id, num) => openComments(id, num)}
                  onDetailOpen={(q) => { setDetailAutoSchedule(false); setDetailQuote(q); }}
                  onScopeOpen={(q) => { setScopePanelAutoSchedule(false); setScopePanelQuote(q); }}
                  onScheduleOpen={(q) => { setScopePanelAutoSchedule(true); setScopePanelQuote(q); }}
                  onSendGeneralLabour={(q) => setGeneralLabourSendQuote(q)}
                  contractors={contractors}
                  quoteReports={quoteReports}
                  materialOrders={materialOrders}
                  sortMode={sortMode}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* ── Checklist Tab ── */}
      {hubTab === 'checklist' && <SchedulingChecklist />}

      {/* ── Timeline Tab ── */}
      {hubTab === 'timeline' && (
        <ProjectTimeline
          quotes={statusQuotes}
          payment1ByQuote={payment1ByQuote}
        />
      )}

      {/* ── Materials Pulse Tab ── */}
      {hubTab === 'materials' && (
        <MaterialsHubTab
          quotes={quotes.filter(q => !archivedSet.has(q.id))}
          quoteReports={quoteReports}
          materialLineItems={materialLineItems}
          materialOrders={materialOrders}
        />
      )}

      {/* ── Archived Tab (P3-verified / Sold Paid in Full) ── */}
      {hubTab === 'archived' && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{archivedQuotes.length} archived job{archivedQuotes.length !== 1 ? 's' : ''}</p>
          </div>
          {archivedQuotes.length === 0 ? (
            <Card className="p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm font-medium text-foreground">No archived jobs</p>
              <p className="text-xs text-muted-foreground mt-1">Jobs move here automatically once Payment 3 is verified or they're marked Sold Paid in Full.</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {archivedQuotes.map(q => {
                const report = quoteReports.find(r => r.quote_id === q.id);
                const completedDate = report?.payment_3_date || q.sold_date || q.updated_date;
                return (
                  <Card key={q.id} className="p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
                          <span className="text-sm font-semibold text-foreground truncate">{q.customer_name}</span>
                          {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}
                          {completedDate ? ` · completed ${format(new Date((completedDate.includes('T') ? completedDate : completedDate + 'T12:00:00')), 'MMM d, yyyy')}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> {q.status === 'Sold Paid in Full' ? 'Paid in Full' : 'P3 Verified'}
                        </span>
                        <Link to={`/quote/${q.id}`}>
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open</Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {detailQuote && <JobDetailDrawer quote={(quotes.find(q => q.id === detailQuote.id) || detailQuote)} autoOpenSchedule={detailAutoSchedule} onClose={() => { setDetailAutoSchedule(false); setDetailQuote(null); }} />}

      {scopePanelQuote && (
        <ScopeSlidePanel
          quote={(quotes.find(q => q.id === scopePanelQuote.id) || scopePanelQuote)}
          materialLineItems={materialLineItems}
          onSendGeneralLabour={(q) => { setScopePanelQuote(null); setGeneralLabourSendQuote(q); }}
          onClose={() => { setScopePanelQuote(null); setScopePanelAutoSchedule(false); }}
          autoOpenSchedule={scopePanelAutoSchedule}
        />
      )}

      {generalLabourSendQuote && (
        <SendScopeDialog
          open={!!generalLabourSendQuote}
          onOpenChange={(open) => { if (!open) setGeneralLabourSendQuote(null); }}
          trade="General Labour"
          quoteId={generalLabourSendQuote.id}
          contractors={labourContractors}
          showAllContractors
          getScopeHtml={() => buildGeneralLabourScopeHtml(generalLabourSendQuote, servicesByQuote[generalLabourSendQuote.id] || [], [])}
        />
      )}
    </div>
  );
}