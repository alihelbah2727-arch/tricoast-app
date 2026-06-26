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
  Search, CalendarClock, User, MapPin, Wrench, Eye, ChevronDown, ChevronRight,
  Zap, Droplets, Wind, Pencil, Save, X, HardHat, CheckCircle2, Clock,
  CalendarDays, MessageSquare, Filter, AlertTriangle, LayoutList, Calendar,
  Package, ShoppingCart, TrendingUp, ArrowRight, Boxes, ExternalLink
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
import SchedulingSmartSummary from '@/components/scheduling/SchedulingSmartSummary';
import SchedulingReadinessBadge from '@/components/scheduling/SchedulingReadinessBadge';
import CapacityPlanningDashboard from '@/components/scheduling/CapacityPlanningDashboard';
import GanttChart from '@/components/scheduling/GanttChart';
import UnifiedScopeMaterialsView from '@/components/scheduling/UnifiedScopeMaterialsView';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';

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
    quoteReports.forEach(r => { if (r.quote_id) map[r.quote_id] = !!r.payment_1_verified; });
    return map;
  }, [quoteReports]);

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
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [storeFilter, setStoreFilter] = useState('All');
  const [districtFilter, setDistrictFilter] = useState('All');
  const [activeDistricts, setActiveDistricts] = useState(null);
  const [showDistrictFilter, setShowDistrictFilter] = useState(false);
  const [statusTab, setStatusTab] = useState(['Sold']);
  const [viewMode, setViewMode] = useState('p1_verified');
  const [actionFilter, setActionFilter] = useState('needs_action');
  const [expandedScope, setExpandedScope] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [viewTab, setViewTab] = useState('list');
  const [capacityExpanded, setCapacityExpanded] = useState(false);
  const [generalLabourSendQuote, setGeneralLabourSendQuote] = useState(null);
  const [metricFilter, setMetricFilter] = useState(null);
  const [detailQuote, setDetailQuote] = useState(null);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditScopes = user?.role === 'admin' || user?.role === 'scheduling';
  const isScheduling = user?.role === 'scheduling';
  const assignedDistricts = user?.assigned_districts || [];
  const { openComments } = useCommentSidebar();

  useEffect(() => {
    if (user && isScheduling && assignedDistricts.length > 0 && activeDistricts === null) {
      setActiveDistricts(new Set(assignedDistricts));
    }
    if (user && isScheduling) setStatusTab(['Sold']);
  }, [user]);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['scheduling-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 500),
  });

  const { data: allServiceItems = [] } = useQuery({
    queryKey: ['scheduling-service-lines', expandedScope],
    queryFn: async () => {
      if (!expandedScope) return [];
      return base44.entities.ServiceLineItem.filter({ quote_id: expandedScope });
    },
    enabled: !!expandedScope,
    staleTime: 0,
  });

  const servicesByQuote = useMemo(() => {
    const map = {};
    allServiceItems.forEach(item => {
      if (!map[item.quote_id]) map[item.quote_id] = [];
      map[item.quote_id].push(item);
    });
    return map;
  }, [allServiceItems]);

  const statusQuotes = useMemo(() =>
    quotes.filter(q => Array.isArray(statusTab) ? statusTab.includes(q.status) : q.status === statusTab),
    [quotes, statusTab]
  );

  const allRegions = useMemo(() => ['All', ...new Set(statusQuotes.map(q => q.region).filter(Boolean))].sort(), [statusQuotes]);
  const allStores = useMemo(() => ['All', ...new Set(statusQuotes.map(q => q.store_name || q.store_number).filter(Boolean))].sort(), [statusQuotes]);
  const allDistricts = useMemo(() => ['All', ...new Set(statusQuotes.map(q => q.district).filter(Boolean))].sort(), [statusQuotes]);

  const needsActionCount = statusQuotes.filter(q => !q.scheduling_notified).length;
  const actionedCount = statusQuotes.filter(q => !!q.scheduling_notified).length;

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['scheduling-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  const payment1VerifiedByQuote = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { if (r.quote_id) map[r.quote_id] = !!r.payment_1_verified; });
    return map;
  }, [quoteReports]);

  const now = new Date();
  const filtered = statusQuotes.filter(q => {
    const matchSearch = !search ||
      q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
      q.renovation_type?.toLowerCase().includes(search.toLowerCase());
    const matchRegion = regionFilter === 'All' || q.region === regionFilter;
    const matchStore = storeFilter === 'All' || q.store_name === storeFilter || q.store_number === storeFilter;
    const matchDistrict = districtFilter === 'All' || q.district === districtFilter;
    const matchAction = actionFilter === 'needs_action' ? !q.scheduling_notified : !!q.scheduling_notified;
    const matchAssigned = !isScheduling || assignedDistricts.length === 0 || viewMode === 'all_sold' || viewMode === 'p1_verified' || !activeDistricts || activeDistricts.has(q.district);
    const matchAllSold = viewMode !== 'all_sold' || q.status === 'Sold';
    const matchP1 = viewMode !== 'p1_verified' || payment1VerifiedByQuote[q.id] === true;
    const matchMetric = !metricFilter ||
      (metricFilter === 'needs_action' && !q.scheduling_notified) ||
      (metricFilter === 'actioned' && q.scheduling_notified) ||
      (metricFilter === 'ready' && q.scheduling_ready) ||
      (metricFilter === 'all');
    return matchSearch && matchRegion && matchStore && matchDistrict && matchAction && matchAssigned && matchAllSold && matchP1 && matchMetric;
  });

  const staleQuoteIds = useMemo(() => {
    if (actionFilter !== 'needs_action') return new Set();
    const stale = new Set();
    filtered.forEach(q => {
      if (!q.scheduling_notified && q.updated_date) {
        const updated = new Date(q.updated_date);
        const hoursSinceUpdate = (now - updated) / (1000 * 60 * 60);
        if (hoursSinceUpdate > 48) stale.add(q.id);
      }
    });
    return stale;
  }, [filtered, actionFilter]);

  const toggleActioned = async (q) => {
    setTogglingId(q.id);
    const newVal = !q.scheduling_notified;
    await base44.entities.Quote.update(q.id, { scheduling_notified: newVal });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    toast.success(newVal ? 'Marked as actioned' : 'Moved back to needs action');
    setTogglingId(null);
  };

  const isLoading = loadingQuotes;

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors-scheduling'],
    queryFn: () => base44.entities.Contractor.list(null, 200),
  });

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
    enabled: quotes.length > 0,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['scheduling-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list(null, 500),
    enabled: quotes.length > 0,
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
    { id: 'materials', label: 'Materials Pulse', icon: Package },
    { id: 'purchasing', label: 'Purchasing', icon: ShoppingCart },
  ];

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
        {HUB_TABS.map(tab => {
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
            <p className="text-sm text-muted-foreground">{statusQuotes.length} project{statusQuotes.length !== 1 ? 's' : ''}</p>
          </div>

          {/* At-a-Glance Metrics */}
          {!loadingQuotes && quotes.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-8">
              <Card className={`p-4 cursor-pointer transition-all hover:shadow-md ${metricFilter === 'all' ? 'ring-2 ring-primary' : ''}`} onClick={() => setMetricFilter('all')}>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-teal-50"><CalendarDays className="w-5 h-5 text-teal-600" /></div>
                  <div><p className="text-xs text-muted-foreground font-medium">Total Projects</p><p className="text-2xl font-bold">{statusQuotes.length}</p></div>
                </div>
              </Card>
              <Card className={`p-4 cursor-pointer transition-all hover:shadow-md ${metricFilter === 'needs_action' ? 'ring-2 ring-amber-500' : ''}`} onClick={() => setMetricFilter('needs_action')}>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-amber-50"><Clock className="w-5 h-5 text-amber-600" /></div>
                  <div><p className="text-xs text-muted-foreground font-medium">Needs Action</p><p className="text-2xl font-bold">{needsActionCount}</p></div>
                </div>
              </Card>
              <Card className={`p-4 cursor-pointer transition-all hover:shadow-md ${metricFilter === 'actioned' ? 'ring-2 ring-emerald-500' : ''}`} onClick={() => setMetricFilter('actioned')}>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-50"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
                  <div><p className="text-xs text-muted-foreground font-medium">Actioned</p><p className="text-2xl font-bold">{actionedCount}</p></div>
                </div>
              </Card>
              <Card className={`p-4 cursor-pointer transition-all hover:shadow-md ${metricFilter === 'ready' ? 'ring-2 ring-blue-500' : ''}`} onClick={() => setMetricFilter('ready')}>
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-blue-50"><HardHat className="w-5 h-5 text-blue-600" /></div>
                  <div><p className="text-xs text-muted-foreground font-medium">Ready to Schedule</p><p className="text-2xl font-bold">{statusQuotes.filter(q => q.scheduling_ready).length}</p></div>
                </div>
              </Card>
            </div>
          )}

          {!loadingQuotes && quotes.length > 0 && (
            <SchedulingSmartSummary quotes={quotes} servicesByQuote={servicesByQuote} />
          )}

          {!loadingQuotes && quotes.length > 0 && (
            <div className="mb-8">
              <button onClick={() => setCapacityExpanded(e => !e)} className="flex items-center gap-2 mb-3 w-full text-left group">
                <Zap className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-bold text-foreground">Capacity Planning</h2>
                {capacityExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
              </button>
              {capacityExpanded && <CapacityPlanningDashboard quotes={quotes} />}
            </div>
          )}

          {!loadingQuotes && quotes.length > 0 && (
            <div className="flex gap-2 mb-6">
              {[
                { id: 'list', label: 'List View', icon: LayoutList },
                { id: 'gantt', label: 'Gantt Chart', icon: CalendarDays },
                { id: 'calendar', label: 'Calendar', icon: Calendar },
              ].map(vt => {
                const Icon = vt.icon;
                return (
                  <button key={vt.id} onClick={() => setViewTab(vt.id)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${viewTab === vt.id ? 'bg-primary text-primary-foreground border-primary shadow-sm' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}>
                    <Icon className="w-4 h-4" />{vt.label}
                  </button>
                );
              })}
            </div>
          )}

          {viewTab === 'gantt' && !loadingQuotes && quotes.length > 0 && (
            <div className="mb-8">
              <div className="bg-card border rounded-xl p-4">
                <GanttChart quotes={quotes.filter(q => q.status === 'Sold' && q.is_active !== false)} payment1ByQuote={payment1ByQuote} payment2ByQuote={payment2ByQuote} poOrderedByQuote={poOrderedByQuote} contractSignedByQuote={contractSignedByQuote} />
              </div>
            </div>
          )}

          {viewTab === 'calendar' && !loadingQuotes && quotes.length > 0 && (
            <div className="mb-8">
              <div className="bg-card border rounded-xl p-4"><TradeCalendarView quotes={quotes} /></div>
            </div>
          )}

          {viewTab === 'list' && (
            <>
              <div className="flex gap-2 mb-4">
                <button onClick={() => setActionFilter('needs_action')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${actionFilter === 'needs_action' ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}>
                  <Clock className="w-4 h-4" />Needs Action
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${actionFilter === 'needs_action' ? 'bg-amber-200 text-amber-800' : 'bg-muted text-muted-foreground'}`}>{needsActionCount}</span>
                </button>
                <button onClick={() => setActionFilter('actioned')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${actionFilter === 'actioned' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}>
                  <CheckCircle2 className="w-4 h-4" />Actioned
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${actionFilter === 'actioned' ? 'bg-emerald-200 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>{actionedCount}</span>
                </button>
              </div>

              <div className="flex gap-2 mb-4">
                <button onClick={() => setViewMode('p1_verified')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${viewMode === 'p1_verified' ? 'bg-teal-50 border-teal-300 text-teal-800' : 'bg-card border-border text-muted-foreground hover:border-teal-300'}`}>
                  <CheckCircle2 className="w-4 h-4" />P1 Verified
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${viewMode === 'p1_verified' ? 'bg-teal-200 text-teal-800' : 'bg-muted text-muted-foreground'}`}>{statusQuotes.filter(q => payment1VerifiedByQuote[q.id] === true).length}</span>
                </button>
                <button onClick={() => setViewMode('all_sold')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${viewMode === 'all_sold' ? 'bg-blue-50 border-blue-300 text-blue-800' : 'bg-card border-border text-muted-foreground hover:border-blue-300'}`}>
                  <Eye className="w-4 h-4" />All Sold Jobs
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${viewMode === 'all_sold' ? 'bg-blue-200 text-blue-800' : 'bg-muted text-muted-foreground'}`}>{statusQuotes.filter(q => q.status === 'Sold').length}</span>
                </button>
              </div>

              {isScheduling && assignedDistricts.length > 0 && viewMode === 'p1_verified' && (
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

              <Card className="p-4 mb-6">
                <div className="flex flex-col gap-3">
                  {metricFilter && (
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-primary">Filtered by: {metricFilter === 'all' ? 'All Projects' : metricFilter === 'needs_action' ? 'Needs Action' : metricFilter === 'actioned' ? 'Actioned' : 'Ready to Schedule'}</p>
                      <button onClick={() => setMetricFilter(null)} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><X className="w-3 h-3" /> Clear filter</button>
                    </div>
                  )}
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input placeholder="Search by customer, quote number, or renovation type..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {allRegions.length > 1 && (
                      <Select value={regionFilter} onValueChange={setRegionFilter}>
                        <SelectTrigger className="w-full"><SelectValue placeholder="Region" /></SelectTrigger>
                        <SelectContent>{allRegions.map(r => <SelectItem key={r} value={r}>{r === 'All' ? 'All Regions' : r}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                    {allDistricts.length > 1 && (
                      <Select value={districtFilter} onValueChange={setDistrictFilter}>
                        <SelectTrigger className="w-full"><SelectValue placeholder="District" /></SelectTrigger>
                        <SelectContent>{allDistricts.map(d => <SelectItem key={d} value={d}>{d === 'All' ? 'All Districts' : d}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                    {allStores.length > 1 && (
                      <Select value={storeFilter} onValueChange={setStoreFilter}>
                        <SelectTrigger className="w-full"><SelectValue placeholder="Store" /></SelectTrigger>
                        <SelectContent>{allStores.map(s => <SelectItem key={s} value={s}>{s === 'All' ? 'All Stores' : s}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </Card>

              {isLoading ? (
                <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
              ) : filtered.length === 0 ? (
                <Card className="p-12 text-center">
                  <CalendarClock className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
                  <p className="text-muted-foreground font-medium">No projects found</p>
                  <p className="text-sm text-muted-foreground mt-1">Try a different filter.</p>
                </Card>
              ) : (
                <div className="rounded-xl border overflow-hidden bg-card">
                  {/* Table Header */}
                  <div className="grid grid-cols-[20px_1fr_140px_120px_100px_120px_180px] gap-3 px-3 py-2 bg-muted/50 border-b text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <div />
                    <div>Customer / Job</div>
                    <div>Renovation</div>
                    <div>Region</div>
                    <div>P1</div>
                    <div>Materials</div>
                    <div className="text-right">Actions</div>
                  </div>

                  {filtered.map((q, idx) => {
                    const isStale = staleQuoteIds.has(q.id);
                    const urgency = paymentUrgencyByQuote[q.id];
                    const p1Verified = payment1VerifiedByQuote[q.id];
                    const p1Known = q.id in payment1VerifiedByQuote;
                    const matEta = materialEtaByQuote[q.id];
                    const hasOnlineMaterials = matEta && matEta.total > 0;
                    const allEtaEntered = hasOnlineMaterials && matEta.withEta === matEta.total;
                    const latestEta = allEtaEntered ? materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta).map(m => m.eta).sort().pop() : null;
                    const hasScheduled = q.trade_start_dates && Object.values(q.trade_start_dates).some(v => v);
                    const isExpanded = expandedScope === q.id;

                    if (hasScheduled && !q.scheduling_notified) {
                      base44.entities.Quote.update(q.id, { scheduling_notified: true }).then(() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] }));
                    }

                    // Row left-border urgency color
                    let rowAccent = '';
                    if (urgency?.label === 'CRITICAL') rowAccent = 'border-l-4 border-l-red-500 bg-red-50/30';
                    else if (urgency?.label === 'Urgent') rowAccent = 'border-l-4 border-l-orange-400 bg-orange-50/20';
                    else if (isStale) rowAccent = 'border-l-4 border-l-amber-400 bg-amber-50/20';

                    return (
                      <React.Fragment key={q.id}>
                        {/* Main Row */}
                        <div
                          className={`grid grid-cols-[20px_1fr_140px_120px_100px_120px_180px] gap-3 px-3 py-2.5 items-center text-sm border-b last:border-b-0 hover:bg-muted/30 transition-colors cursor-pointer ${rowAccent} ${isExpanded ? 'bg-muted/20' : ''}`}
                          onClick={() => setExpandedScope(isExpanded ? null : q.id)}
                        >
                          {/* Expand chevron */}
                          <div className="text-muted-foreground">
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </div>

                          {/* Customer / Job */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold truncate">{q.customer_name}</span>
                              {hasScheduled && <span className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-800 text-xs font-medium"><CheckCircle2 className="w-3 h-3" />Sched.</span>}
                              {urgency && <span className="shrink-0 text-xs">{urgency.emoji}</span>}
                              {isStale && !urgency && <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                            </div>
                            <span className="text-xs text-muted-foreground font-mono">{q.quote_number}</span>
                          </div>

                          {/* Renovation */}
                          <div className="text-xs text-muted-foreground truncate">{q.renovation_type || '—'}</div>

                          {/* Region */}
                          <div className="text-xs text-muted-foreground truncate">{q.region || '—'}</div>

                          {/* P1 */}
                          <div>
                            {p1Known ? (
                              p1Verified
                                ? <span className="flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" />Verified</span>
                                : <span className="flex items-center gap-1 text-xs text-slate-500"><Clock className="w-3.5 h-3.5" />Pending</span>
                            ) : <span className="text-xs text-muted-foreground">—</span>}
                          </div>

                          {/* Materials */}
                          <div>
                            {hasOnlineMaterials ? (
                              allEtaEntered
                                ? <span className="flex items-center gap-1 text-xs text-teal-700"><Package className="w-3.5 h-3.5" />{latestEta ? format(new Date(latestEta + 'T12:00:00'), 'MMM d') : 'Ready'}</span>
                                : <span className="flex items-center gap-1 text-xs text-blue-600"><Package className="w-3.5 h-3.5" />{matEta.withEta}/{matEta.total} ETA</span>
                            ) : <span className="text-xs text-muted-foreground">—</span>}
                          </div>

                          {/* Actions — stop propagation so row click doesn't interfere */}
                          <div className="flex items-center gap-1 justify-end" onClick={e => e.stopPropagation()}>
                            <Button
                              size="sm"
                              variant={q.scheduling_notified ? 'outline' : 'default'}
                              className={`h-7 text-xs px-2 gap-1 ${q.scheduling_notified ? 'text-emerald-700 border-emerald-300 hover:bg-emerald-50' : 'bg-amber-500 hover:bg-amber-600 text-white border-0'}`}
                              disabled={togglingId === q.id}
                              onClick={() => toggleActioned(q)}
                            >
                              {q.scheduling_notified ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              {q.scheduling_notified ? 'Actioned' : 'Action'}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Comments" onClick={() => openComments(q.id, q.quote_number)}>
                              <MessageSquare className="w-3.5 h-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="View Details" onClick={() => setDetailQuote(q)}>
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            <div onClick={e => e.stopPropagation()}>
                              <SchedulingReadinessBadge quote={q} onRefreshed={() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] })} />
                            </div>
                          </div>
                        </div>

                        {/* Expanded Row — Scope Panel */}
                        {isExpanded && (
                          <div className="border-b bg-muted/10">
                            {/* Inline summary strip */}
                            <div className="px-6 py-2 border-b bg-muted/20 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
                              {q.sales_rep_name && <span className="flex items-center gap-1"><User className="w-3 h-3" />{q.sales_rep_name}</span>}
                              {q.customer_address && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{q.customer_address}</span>}
                              {urgency && <span className={`px-2 py-0.5 rounded-full border font-medium ${urgency.color}`}>{urgency.emoji} {urgency.label} — {urgency.days}d unscheduled</span>}
                              {isStale && !urgency && <span className="flex items-center gap-1 text-amber-700"><AlertTriangle className="w-3 h-3" />Stale ({Math.round((now - new Date(q.updated_date)) / (1000 * 60 * 60))}h)</span>}
                              <span className="ml-auto">Updated {q.updated_date ? format(new Date(q.updated_date), 'MMM d, yyyy') : '—'}</span>
                            </div>
                            {canEditScopes ? (
                              <div className="px-5 pb-5 pt-2">
                                <ScopePanel
                                  quote={q}
                                  services={servicesByQuote[q.id] || []}
                                  buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(q, servicesByQuote[q.id] || [], [])}
                                  onSendGeneralLabour={() => setGeneralLabourSendQuote(q)}
                                  onQuoteUpdate={async (data) => {
                                    await base44.entities.Quote.update(q.id, data);
                                    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
                                  }}
                                  suggestedScheduleDate={(() => {
                                    const onlineItems = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta);
                                    if (onlineItems.length === 0) return undefined;
                                    return onlineItems.map(m => m.eta).sort().pop();
                                  })()}
                                />
                              </div>
                            ) : (
                              <div className="px-5 py-3"><UnifiedScopeMaterialsView quote={q} /></div>
                            )}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Materials Pulse Tab ── */}
      {hubTab === 'materials' && (
        <MaterialsPulseTab
          quotes={quotes}
          quoteReports={quoteReports}
          materialLineItems={materialLineItems}
          materialOrders={materialOrders}
        />
      )}

      {/* ── Purchasing Tab ── */}
      {hubTab === 'purchasing' && <PurchasingTab />}

      {detailQuote && <JobDetailDrawer quote={detailQuote} onClose={() => setDetailQuote(null)} />}

      {generalLabourSendQuote && (
        <SendScopeDialog
          open={!!generalLabourSendQuote}
          onOpenChange={(open) => { if (!open) setGeneralLabourSendQuote(null); }}
          trade="General Labour"
          quoteId={generalLabourSendQuote.id}
          contractors={contractors}
          getScopeHtml={() => buildGeneralLabourScopeHtml(generalLabourSendQuote, servicesByQuote[generalLabourSendQuote.id] || [], [])}
        />
      )}
    </div>
  );
}