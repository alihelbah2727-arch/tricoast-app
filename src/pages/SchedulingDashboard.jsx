import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, CalendarClock, User, MapPin, Wrench, Eye, ChevronDown, ChevronRight, Zap, Droplets, Wind, Pencil, Save, X, HardHat, CheckCircle2, Clock, ArrowLeft, CalendarDays, MessageSquare, Filter, AlertTriangle } from 'lucide-react';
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

const CATEGORY_CONFIG = {
  Plumbing:   { icon: Droplets, color: 'bg-blue-50 text-blue-700 border-blue-200' },
  Electrical: { icon: Zap,      color: 'bg-amber-50 text-amber-700 border-amber-200' },
  HVAC:       { icon: Wind,     color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Custom:     { icon: Wrench,   color: 'bg-purple-50 text-purple-700 border-purple-200' },
};

function ScopeSection({ quoteId, servicesByQuote, onItemsUpdated }) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [saving, setSaving] = useState(false);
  const items = servicesByQuote[quoteId] || [];

  if (items.length === 0) return null;

  const grouped = items.reduce((acc, item) => {
    const cat = item.category || 'Custom';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditValues({
      scope_description: item.scope_description || item.description || '',
      contractor_notes: item.contractor_notes || '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues({});
  };

  const saveEdit = async (itemId) => {
    setSaving(true);
    await base44.entities.ServiceLineItem.update(itemId, editValues);
    setSaving(false);
    setEditingId(null);
    setEditValues({});
    if (onItemsUpdated) onItemsUpdated();
    toast.success('Scope details saved');
  };

  return (
    <div className="border-t pt-3">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-full text-left"
      >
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
                  <Icon className="w-3 h-3" />
                  {category}
                </div>
                <ul className="space-y-2 pl-1">
                  {catItems.map(item => (
                    <li key={item.id} className="text-xs bg-muted/40 rounded-lg p-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-foreground">{item.line_item_name}</span>
                        {editingId !== item.id && (
                          <button
                            onClick={() => startEdit(item)}
                            className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                            title="Edit scope"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      {editingId === item.id ? (
                        <div className="mt-2 space-y-2">
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Scope Description</label>
                            <textarea
                              className="w-full px-2 py-1.5 rounded-md border border-input bg-background text-xs resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                              rows={3}
                              value={editValues.scope_description}
                              onChange={e => setEditValues(v => ({ ...v, scope_description: e.target.value }))}
                              placeholder="Describe the scope of work..."
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Contractor Notes</label>
                            <textarea
                              className="w-full px-2 py-1.5 rounded-md border border-input bg-background text-xs resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                              rows={2}
                              value={editValues.contractor_notes}
                              onChange={e => setEditValues(v => ({ ...v, contractor_notes: e.target.value }))}
                              placeholder="Special instructions..."
                            />
                          </div>
                          <div className="flex gap-1.5 justify-end">
                            <button onClick={cancelEdit} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded border">
                              <X className="w-3 h-3" /> Cancel
                            </button>
                            <button
                              onClick={() => saveEdit(item.id)}
                              disabled={saving}
                              className="flex items-center gap-1 text-xs bg-primary text-primary-foreground px-2 py-1 rounded hover:bg-primary/90 disabled:opacity-50"
                            >
                              <Save className="w-3 h-3" /> Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {(() => {
                            const trade = getItemTrade(item);
                            const desc = getScopeDesc(item, trade);
                            return desc ? <p className="text-muted-foreground mt-0.5 leading-relaxed">{desc}</p> : null;
                          })()}
                          {item.contractor_notes && (
                            <p className="mt-1 text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 leading-relaxed">📝 {item.contractor_notes}</p>
                          )}
                          {item.assigned_scopes?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {item.assigned_scopes.map(scope => (
                                <span key={scope} className="px-1.5 py-0.5 bg-muted rounded text-xs text-muted-foreground">{scope}</span>
                              ))}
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

export default function SchedulingDashboard() {
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [storeFilter, setStoreFilter] = useState('All');
  const [districtFilter, setDistrictFilter] = useState('All');
  // For scheduling users with assigned districts, track which of their districts are active
  const [activeDistricts, setActiveDistricts] = useState(null); // null = not yet initialized
  const [showDistrictFilter, setShowDistrictFilter] = useState(false); // toggle for multi-select dropdown
  const [compactMode, setCompactMode] = useState(false); // toggle for compact list view
  const [showFilters, setShowFilters] = useState(true); // toggle for filter panel visibility
  const [statusTab, setStatusTab] = useState(['Sold']);
  const [viewMode, setViewMode] = useState('my_districts'); // 'my_districts' | 'all_sold'
  const [actionFilter, setActionFilter] = useState('needs_action');
  const [expandedScope, setExpandedScope] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditScopes = user?.role === 'admin' || user?.role === 'scheduling';
  const isScheduling = user?.role === 'scheduling';
  const assignedDistricts = user?.assigned_districts || [];
  const { openComments } = useCommentSidebar();

  // Initialize activeDistricts for scheduling users once user loads
  useEffect(() => {
    if (user && isScheduling && assignedDistricts.length > 0 && activeDistricts === null) {
      setActiveDistricts(new Set(assignedDistricts));
    }
    if (user && isScheduling) {
      setStatusTab(['Sold']);
    }
  }, [user]);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['scheduling-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 500),
  });

  const { data: allServiceItems = [], isLoading: loadingServices } = useQuery({
    queryKey: ['scheduling-service-lines'],
    queryFn: () => base44.entities.ServiceLineItem.list(null, 2000),
    enabled: quotes.length > 0,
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
    // For scheduling users in 'my_districts' mode, filter by their districts
    const matchAssigned = !isScheduling || assignedDistricts.length === 0 || viewMode === 'all_sold' || !activeDistricts || activeDistricts.has(q.district);
    // In 'all_sold' mode, only show Sold status
    const matchAllSold = viewMode !== 'all_sold' || q.status === 'Sold';
    return matchSearch && matchRegion && matchStore && matchDistrict && matchAction && matchAssigned && matchAllSold;
  });

  // Smart highlighting: identify quotes that need action and are stale (>48 hours since last update)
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

  const isLoading = loadingQuotes || loadingServices;

  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [capacityExpanded, setCapacityExpanded] = useState(false);
  const [ganttExpanded, setGanttExpanded] = useState(false);
  const [generalLabourSendQuote, setGeneralLabourSendQuote] = useState(null); // quote to send general labour for

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors-scheduling'],
    queryFn: () => base44.entities.Contractor.list(null, 200),
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['scheduling-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  // Build maps from quoteReports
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

  // Build map of quote_id -> earliest PO ordered date (finished or rough vendor order date)
  const poOrderedByQuote = useMemo(() => {
    // Map materialOrderId -> earliest vendor order date
    const orderDateMap = {};
    materialOrders.forEach(mo => {
      const dates = [mo.finished_vendor_order_date, mo.rough_vendor_order_date].filter(Boolean);
      if (dates.length === 0) return;
      const earliest = dates.sort()[0];
      orderDateMap[mo.id] = earliest;
    });
    // Map quote_id -> earliest PO date via material line items
    const map = {};
    materialLineItems.forEach(item => {
      if (!item.quote_id || !item.material_order_id) return;
      const d = orderDateMap[item.material_order_id];
      if (!d) return;
      if (!map[item.quote_id] || d < map[item.quote_id]) map[item.quote_id] = d;
    });
    return map;
  }, [materialOrders, materialLineItems]);

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2.5 rounded-xl bg-teal-500/10">
            <CalendarClock className="w-5 h-5 text-teal-600" />
          </div>
          <h1 className="text-2xl font-bold">Scheduling Dashboard</h1>
        </div>
        <p className="text-sm text-muted-foreground ml-14">
          {`${statusQuotes.length} project${statusQuotes.length !== 1 ? 's' : ''}`}
        </p>
      </div>

      {/* Smart Summary */}
      {!loadingQuotes && quotes.length > 0 && (
        <SchedulingSmartSummary quotes={quotes} servicesByQuote={servicesByQuote} />
      )}

      {/* Capacity Planning */}
      {!loadingQuotes && quotes.length > 0 && (
        <div className="mb-8">
          <button
            onClick={() => setCapacityExpanded(e => !e)}
            className="flex items-center gap-2 mb-3 w-full text-left group"
          >
            <Zap className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-bold text-foreground">Capacity Planning</h2>
            {capacityExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
          </button>
          {capacityExpanded && <CapacityPlanningDashboard quotes={quotes} />}
        </div>
      )}

      {/* Gantt Chart */}
      {!loadingQuotes && quotes.length > 0 && (
        <div className="mb-8">
          <button
            onClick={() => setGanttExpanded(e => !e)}
            className="flex items-center gap-2 mb-3 w-full text-left group"
          >
            <CalendarDays className="w-4 h-4 text-blue-500" />
            <h2 className="text-sm font-bold text-foreground">Gantt Chart</h2>
            {ganttExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
          </button>
          {ganttExpanded && (
            <div className="bg-card border rounded-xl p-4">
              <GanttChart
                quotes={quotes.filter(q => q.status === 'Sold' && q.is_active !== false)}
                payment1ByQuote={payment1ByQuote}
                payment2ByQuote={payment2ByQuote}
                poOrderedByQuote={poOrderedByQuote}
                contractSignedByQuote={contractSignedByQuote}
              />
            </div>
          )}
        </div>
      )}

      {/* Master Calendar */}
      <div className="mb-8">
        <button
          onClick={() => setCalendarExpanded(e => !e)}
          className="flex items-center gap-2 mb-3 w-full text-left group"
        >
          <CalendarDays className="w-4 h-4 text-teal-600" />
          <h2 className="text-sm font-bold text-foreground">Job Start Date Calendar</h2>
          {calendarExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
        </button>
        {calendarExpanded && <TradeCalendarView quotes={quotes} />}
      </div>

      {/* View Controls */}
      <div className="flex flex-wrap gap-2 mb-4 items-center justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setActionFilter('needs_action')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
              actionFilter === 'needs_action'
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-card border-border text-muted-foreground hover:border-primary/40'
            }`}
          >
            <Clock className="w-4 h-4" />
            Needs Action
            <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${actionFilter === 'needs_action' ? 'bg-amber-200 text-amber-800' : 'bg-muted text-muted-foreground'}`}>
              {needsActionCount}
            </span>
          </button>
          <button
            onClick={() => setActionFilter('actioned')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
              actionFilter === 'actioned'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-card border-border text-muted-foreground hover:border-primary/40'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Actioned
            <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${actionFilter === 'actioned' ? 'bg-emerald-200 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
              {actionedCount}
            </span>
          </button>
        </div>
        <Button
          variant={compactMode ? 'default' : 'outline'}
          size="sm"
          onClick={() => setCompactMode(!compactMode)}
          className="gap-1.5"
        >
          <Filter className="w-3.5 h-3.5" />
          {compactMode ? 'Compact' : 'Detailed'} View
        </Button>
      </div>



      {/* View Mode Toggle — only for scheduling users with assigned districts */}
      {isScheduling && assignedDistricts.length > 0 && (
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setViewMode('my_districts')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
              viewMode === 'my_districts'
                ? 'bg-teal-50 border-teal-300 text-teal-800'
                : 'bg-card border-border text-muted-foreground hover:border-teal-300'
            }`}
          >
            <MapPin className="w-4 h-4" />
            My Districts
          </button>
          <button
            onClick={() => setViewMode('all_sold')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
              viewMode === 'all_sold'
                ? 'bg-blue-50 border-blue-300 text-blue-800'
                : 'bg-card border-border text-muted-foreground hover:border-blue-300'
            }`}
          >
            <Eye className="w-4 h-4" />
            All Sold Jobs
          </button>
        </div>
      )}

      {/* District Territory Filter — Multi-select Dropdown (Contextual Nav) */}
      {isScheduling && assignedDistricts.length > 0 && viewMode === 'my_districts' && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your Districts</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDistrictFilter(!showDistrictFilter)}
              className="h-7 text-xs gap-1"
            >
              <Filter className="w-3 h-3" />
              {showDistrictFilter ? 'Hide' : 'Select'} Districts
            </Button>
          </div>
          {showDistrictFilter && (
            <Card className="p-3">
              <div className="flex flex-wrap gap-2">
                {assignedDistricts.map(d => {
                  const isActive = activeDistricts?.has(d);
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        setActiveDistricts(prev => {
                          const next = new Set(prev);
                          if (next.has(d)) { next.delete(d); } else { next.add(d); }
                          return next;
                        });
                      }}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${
                        isActive
                          ? 'bg-teal-500 text-white border-teal-500'
                          : 'bg-card text-muted-foreground border-border hover:border-teal-400'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
                <button
                  onClick={() => setActiveDistricts(new Set(assignedDistricts))}
                  className="px-3 py-1.5 rounded-full text-sm font-medium border border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary/60 transition-all"
                >
                  Show All
                </button>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Density Controls */}
      <div className="flex items-center justify-between mb-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          className="gap-1.5 text-xs"
        >
          <Filter className="w-3.5 h-3.5" />
          {showFilters ? 'Hide' : 'Show'} Filters
        </Button>
        <Button
          variant={compactMode ? 'default' : 'outline'}
          size="sm"
          onClick={() => setCompactMode(!compactMode)}
          className="gap-1.5 text-xs"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${compactMode ? 'rotate-180' : ''}`} />
          {compactMode ? 'Compact' : 'Comfortable'} Mode
        </Button>
      </div>

      {/* Collapsible Filters */}
      {showFilters && (
        <Card className="p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer, quote number, or renovation type..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className={compactMode ? 'h-8 text-sm' : 'pl-9'}
              />
            </div>
            {allRegions.length > 1 && (
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className={`w-full sm:w-44 ${compactMode ? 'h-8 text-xs' : ''}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allRegions.map(r => <SelectItem key={r} value={r}>{r === 'All' ? 'All Regions' : r}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {allDistricts.length > 1 && (
              <Select value={districtFilter} onValueChange={setDistrictFilter}>
                <SelectTrigger className={`w-full sm:w-44 ${compactMode ? 'h-8 text-xs' : ''}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allDistricts.map(d => <SelectItem key={d} value={d}>{d === 'All' ? 'All Districts' : d}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {allStores.length > 1 && (
              <Select value={storeFilter} onValueChange={setStoreFilter}>
                <SelectTrigger className={`w-full sm:w-44 ${compactMode ? 'h-8 text-xs' : ''}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allStores.map(s => <SelectItem key={s} value={s}>{s === 'All' ? 'All Stores' : s}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
        </Card>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <CalendarClock className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground font-medium">No projects found</p>
          <p className="text-sm text-muted-foreground mt-1">Try a different filter.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map(q => {
            const isStale = staleQuoteIds.has(q.id);
            return (
            <Card key={q.id} className={`overflow-hidden transition-all ${isStale ? 'border-2 border-amber-400 bg-amber-50/30 shadow-md' : ''}`}>
              {/* Quote summary row */}
              <div className={compactMode ? 'p-3 flex flex-col sm:flex-row sm:items-center gap-2' : 'p-5 flex flex-col sm:flex-row sm:items-center gap-4'}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={`font-mono text-primary font-semibold ${compactMode ? 'text-xs' : 'text-xs'}`}>{q.quote_number}</p>
                    {isStale && (
                      <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">
                        <AlertTriangle className="w-2.5 h-2.5" />
                        <span className="hidden sm:inline">Stale</span> ({Math.round((now - new Date(q.updated_date)) / (1000 * 60 * 60))}h)
                      </div>
                    )}
                    <h3 className={compactMode ? 'text-sm font-semibold' : 'text-base font-semibold'}>{q.customer_name}</h3>
                    <StatusPill status={q.status} />
                  </div>
                  {!compactMode && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm text-muted-foreground">
                      {q.renovation_type && <span className="flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" />{q.renovation_type}</span>}
                      {q.sales_rep_name && <span className="flex items-center gap-1.5"><User className="w-3.5 h-3.5" />{q.sales_rep_name}</span>}
                      {q.region && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{q.region}</span>}
                      {q.customer_address && <span className="text-xs">{q.customer_address}</span>}
                    </div>
                  )}
                  {compactMode && (
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-muted-foreground">
                      {q.renovation_type && <span className="flex items-center gap-1"><Wrench className="w-3 h-3" />{q.renovation_type}</span>}
                      {q.sales_rep_name && <span className="flex items-center gap-1"><User className="w-3 h-3" />{q.sales_rep_name}</span>}
                      {q.region && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{q.region}</span>}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {!compactMode && (
                    <span className="text-xs text-muted-foreground hidden sm:block">
                      Updated {q.updated_date ? format(new Date(q.updated_date), 'MMM d, yyyy') : '—'}
                    </span>
                  )}
                  <Button
                    size={compactMode ? 'sm' : 'sm'}
                    variant={q.scheduling_notified ? 'outline' : 'default'}
                    className={`gap-1.5 ${compactMode ? 'h-7 text-xs' : 'h-8 text-xs'} ${q.scheduling_notified ? 'text-emerald-700 border-emerald-300 hover:bg-emerald-50' : 'bg-amber-500 hover:bg-amber-600 text-white border-0'}`}
                    disabled={togglingId === q.id}
                    onClick={() => toggleActioned(q)}
                  >
                    {q.scheduling_notified
                      ? <><CheckCircle2 className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} /> {compactMode ? 'Done' : 'Actioned'}</>
                      : <><Clock className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} /> {compactMode ? 'Action' : 'Mark Actioned'}</>
                    }
                  </Button>
                  {canEditScopes && (
                    <Button
                      size="sm"
                      variant={expandedScope === q.id ? 'secondary' : 'outline'}
                      className={`gap-1.5 ${compactMode ? 'h-7 text-xs' : 'h-8 text-xs'}`}
                      onClick={() => setExpandedScope(expandedScope === q.id ? null : q.id)}
                    >
                      <HardHat className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                      {!compactMode && 'Scope Documents'}
                      {expandedScope === q.id ? <ChevronDown className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} /> : <ChevronRight className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className={`gap-1.5 ${compactMode ? 'h-7 text-xs' : 'h-8 text-xs'}`} onClick={() => openComments(q.id, q.quote_number)}>
                    <MessageSquare className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                    {!compactMode && 'Comments'}
                  </Button>
                  <Button size="sm" variant="outline" className={`gap-1.5 ${compactMode ? 'h-7 text-xs' : 'h-8 text-xs'}`} onClick={() => navigate(`/quote-preview/${q.id}`)}>
                    <Eye className={compactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                    {!compactMode && 'View Quote'}
                  </Button>
                  <SchedulingReadinessBadge
                    quote={q}
                    onRefreshed={() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] })}
                  />
                </div>
              </div>

              {/* Scope Details (inline quick view) */}
              {(servicesByQuote[q.id]?.length > 0) && expandedScope !== q.id && (
                <div className={compactMode ? 'px-3 pb-3 border-t pt-2' : 'px-5 pb-4 border-t pt-3'}>
                  <ScopeSection
                    quoteId={q.id}
                    servicesByQuote={servicesByQuote}
                    onItemsUpdated={() => queryClient.invalidateQueries({ queryKey: ['scheduling-service-lines'] })}
                  />
                </div>
              )}

              {/* Full Scope Panel — admin/scheduling only */}
              {canEditScopes && expandedScope === q.id && (
                <div className={compactMode ? 'border-t px-3 pb-3 pt-1 bg-muted/20' : 'border-t px-5 pb-5 pt-1 bg-muted/20'}>
                  <ScopePanel
                    quote={q}
                    services={servicesByQuote[q.id] || []}
                    buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(q, servicesByQuote[q.id] || [], [])}
                    onSendGeneralLabour={() => setGeneralLabourSendQuote(q)}
                    onQuoteUpdate={async (data) => {
                      await base44.entities.Quote.update(q.id, data);
                      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
                    }}
                  />
                </div>
              )}
            </Card>
          );
          })}
        </div>
      )}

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