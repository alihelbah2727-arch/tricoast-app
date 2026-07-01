import React, { useState, useMemo, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Search, Package, Download, Plus, Edit, Send, Trash2, Loader2, ChevronDown, ChevronUp, ArrowUpDown, AlertTriangle, Bell, MessageSquare, Eye } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import SendPODialog from '@/components/materialorders/SendPODialog';
import SourceBadge from '@/components/materialorders/SourceBadge';
import MaterialETATimeline from '@/components/materialorders/MaterialETATimeline';
import { format } from 'date-fns';
import { useNavigate, Link } from 'react-router-dom';
import { toast } from 'sonner';

const STATUS_STYLES = {
  Draft:              { bg: 'bg-slate-100',   text: 'text-slate-700',   dot: 'bg-slate-400' },
  'In-progress':      { bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-400' },
  Sent:               { bg: 'bg-blue-50',     text: 'text-blue-700',    dot: 'bg-blue-400' },
  Sold:               { bg: 'bg-emerald-50',  text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Sold Paid in Full':{ bg: 'bg-purple-50',   text: 'text-purple-700',  dot: 'bg-purple-400' },
  Incomplete:         { bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-400' },
  Complete:           { bg: 'bg-emerald-50',  text: 'text-emerald-700', dot: 'bg-emerald-400' },
};

function StatusPill({ status }) {
  const s = STATUS_STYLES[status] || { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${s.bg} ${s.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

function ValidationBadge({ issues }) {
  const [open, setOpen] = useState(false);
  if (!issues || issues.length === 0) return null;
  return (
    <div className="relative inline-block">
      <button
        onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-xs font-medium text-amber-700 hover:bg-amber-100 transition-colors"
      >
        <AlertTriangle className="w-3 h-3" />
        {issues.length} issue{issues.length > 1 ? 's' : ''}
      </button>
      {open && (
        <div className="absolute z-50 left-0 top-full mt-1 w-56 bg-white border border-amber-200 rounded-lg shadow-lg p-3">
          <p className="text-xs font-semibold text-amber-800 mb-2">Needs Attention</p>
          <ul className="space-y-1">
            {issues.map((issue, i) => (
              <li key={i} className="text-xs text-amber-700 flex items-start gap-1.5">
                <span className="mt-0.5 shrink-0">•</span>{issue}
              </li>
            ))}
          </ul>
          <button onClick={e => { e.stopPropagation(); setOpen(false); }} className="mt-2 text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
        </div>
      )}
    </div>
  );
}

function MaterialsTable({ materials, vendorMap }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/20">
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Allowance</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Source</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Vendor</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground hidden lg:table-cell">Description</th>
          </tr>
        </thead>
        <tbody>
          {materials.map((m, idx) => {
            const vendor = vendorMap?.[m.vendor_id] || vendorMap?.[m.vendor_name];
            return (
              <tr key={idx} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                <td className="px-3 py-2 font-medium">{m.material}</td>
                <td className="px-3 py-2 text-muted-foreground font-mono text-xs">{m.sku || '—'}</td>
                <td className="px-3 py-2 text-center">{m.quantity || 1}</td>
                <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-right">${(m.material_allowance || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-center"><SourceBadge source={m.source} itemId={m.id} eta={m.eta} /></td>
                <td className="px-3 py-2 text-xs">
                  {vendor ? (
                    <div>
                      <div className="font-medium text-foreground">{vendor.name}</div>
                      {vendor.email && <a href={`mailto:${vendor.email}`} className="text-primary hover:underline">{vendor.email}</a>}
                    </div>
                  ) : m.vendor_name ? <span className="text-muted-foreground">{m.vendor_name}</span> : '—'}
                </td>
                <td className="px-3 py-2 text-muted-foreground text-xs hidden lg:table-cell">{m.description || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CommentsSection({ entityId, comments = [], currentUser, onSave }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const newComment = {
      text: text.trim(),
      author: currentUser?.full_name || currentUser?.email || 'Unknown',
      author_email: currentUser?.email || '',
      timestamp: new Date().toISOString(),
    };
    await onSave(entityId, [...comments, newComment]);
    setText('');
    setSaving(false);
  };

  return (
    <div className="px-4 py-3 border-t bg-muted/10">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
        <MessageSquare className="w-3.5 h-3.5" /> Comments {comments.length > 0 && `(${comments.length})`}
      </p>
      {comments.length > 0 && (
        <div className="space-y-2 mb-3 max-h-40 overflow-y-auto">
          {comments.map((c, i) => (
            <div key={i} className="bg-white border rounded-md px-3 py-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-foreground">{c.author}</span>
                <span className="text-xs text-muted-foreground">{c.timestamp ? format(new Date(c.timestamp), 'MMM d, h:mm a') : ''}</span>
              </div>
              <p className="text-xs text-foreground">{c.text}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-end">
        <Textarea
          placeholder="Add a comment..."
          value={text}
          onChange={e => setText(e.target.value)}
          className="text-xs min-h-[60px] resize-none flex-1"
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAdd(); }}
        />
        <Button size="sm" onClick={handleAdd} disabled={saving || !text.trim()} className="gap-1.5 shrink-0">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
          Post
        </Button>
      </div>
    </div>
  );
}

// Unified card for both quote-linked and standalone POs
function UnifiedOrderCard({ item, materials, vendorMap, currentUser, onSaveComments, isSalesRep, quoteReport, quoteComments, onQuoteStatusChange, materialOrders, onSendPO, onDeletePO, sendingEmail, deletingId, onStatusChange }) {
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isStandalone = item._type === 'standalone';
  const totalAllowance = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
  const visibleMaterials = expanded ? materials : materials.slice(0, 4);
  const commentCount = (item.comments?.length || 0) + (quoteComments?.length || 0);

  // Validation issues
  const issues = useMemo(() => {
    const list = [];
    if (isStandalone) {
      if (!item.delivery_date) list.push('Missing delivery date');
      if (!item.customer_address) list.push('Missing delivery address');
    } else {
      if (!item.customer_address) list.push('Missing delivery address');
    }
    const onlineMissingEta = materials.filter(m => m.source === 'Online' && !m.eta);
    if (onlineMissingEta.length > 0) list.push(`${onlineMissingEta.length} online item${onlineMissingEta.length > 1 ? 's' : ''} missing ETA`);
    return list;
  }, [item, materials, isStandalone]);

  const [creatingPO, setCreatingPO] = useState(false);
  const handleEditQuotePO = async () => {
    const existing = materialOrders?.find(po => po.order_number === item.quote_number);
    if (existing) { navigate(`/material-order-edit/${existing.id}`); return; }
    setCreatingPO(true);
    const poMaterials = materials.filter(m => m.material);
    const totalAmount = poMaterials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
    const created = await base44.entities.MaterialOrder.create({
      order_number: item.quote_number,
      customer_name: item.customer_name || '',
      customer_email: item.customer_email || '',
      customer_phone: item.customer_phone || '',
      customer_address: item.customer_address || '',
      order_date: new Date().toISOString().split('T')[0],
      status: 'Incomplete',
      total_amount: totalAmount,
      target_store_number: item.store_number || '',
      target_store_name: item.store_name || '',
    });
    for (const m of poMaterials) {
      const { id: mid, created_date, updated_date, created_by, quote_id, ...mData } = m;
      await base44.entities.MaterialLineItem.create({ ...mData, material_order_id: created.id });
    }
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    setCreatingPO(false);
    navigate(`/material-order-edit/${created.id}`);
  };

  const linkedPO = !isStandalone && materialOrders?.find(po => po.order_number === item.quote_number);

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 bg-muted/30 border-b">
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          {/* Type badge */}
          <span className={`text-xs font-medium px-2 py-0.5 rounded shrink-0 ${isStandalone ? 'bg-secondary/20 text-secondary' : 'bg-primary/10 text-primary'}`}>
            {isStandalone ? 'Standalone PO' : 'Quote'}
          </span>

          <span className="text-sm font-semibold truncate">{item.customer_name}</span>

          {isStandalone ? (
            <Link to={`/material-order-edit/${item.id}`} className="text-xs text-muted-foreground hover:text-primary font-mono shrink-0">{item.order_number}</Link>
          ) : (
            <Link to={`/quote/${item.id}`} className="text-xs text-muted-foreground hover:text-primary font-mono shrink-0">{item.quote_number}</Link>
          )}

          {item.store_name && <span className="text-xs text-muted-foreground hidden sm:inline">{item.store_name}{item.store_number ? ` #${item.store_number}` : ''}</span>}

          {isStandalone ? (
            <>
              {item.delivery_date && <span className="text-xs text-amber-600 font-medium">Del: {format(new Date(item.delivery_date), 'MMM d, yyyy')}</span>}
              {item.materials_arrived_date && <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">Arrived: {format(new Date(item.materials_arrived_date), 'MMM d, yyyy')}</span>}
              <Select value={item.status} onValueChange={val => onStatusChange(item.id, val)}>
                <SelectTrigger className="h-6 text-xs px-1 w-auto border-none shadow-none p-0 focus:ring-0">
                  <StatusPill status={item.status} />
                </SelectTrigger>
                <SelectContent>
                  {['Incomplete', 'Complete'].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </>
          ) : (
            <>
              {item.renovation_type && <span className="text-xs bg-muted px-2 py-0.5 rounded hidden md:inline">{item.renovation_type}</span>}
              {!isSalesRep ? (
                <Select value={item.status} onValueChange={val => onQuoteStatusChange(item.id, val)}>
                  <SelectTrigger className="h-6 text-xs px-1 w-auto border-none shadow-none p-0 focus:ring-0">
                    <StatusPill status={item.status} />
                  </SelectTrigger>
                  <SelectContent>
                    {['New', 'In-progress', 'Sent', 'Sold', 'Sold Paid in Full', 'Ready for Scheduling'].map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <StatusPill status={item.status} />
              )}
            </>
          )}

          {quoteReport && (
            quoteReport.payment_1_verified
              ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">✓ P1 Received</span>
              : quoteReport.payment_1_amount > 0
                ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700">⏳ P1 Pending</span>
                : null
          )}

          <ValidationBadge issues={issues} />

          {commentCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-xs font-medium text-blue-700">
              <MessageSquare className="w-3 h-3" />{commentCount}
            </span>
          )}
        </div>

        <div className="flex gap-1 shrink-0 items-center">
          <span className="text-sm font-semibold text-primary mr-1">${totalAllowance.toFixed(2)}</span>

          {isStandalone ? (
            <>
              <Link to={`/material-order/${item.id}`}>
                <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Eye className="w-3.5 h-3.5" /><span className="hidden sm:inline">View</span></Button>
              </Link>
              <Link to={`/material-order-edit/${item.id}`}>
                <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Edit className="w-3.5 h-3.5" /><span className="hidden sm:inline">Edit</span></Button>
              </Link>
              <Button variant="ghost" size="sm" onClick={() => onSendPO(item)} disabled={sendingEmail === item.id} className="h-7 px-2 gap-1 text-xs">
                {sendingEmail === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Send</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onDeletePO(item.id)} disabled={deletingId === item.id} className="h-7 px-2 text-destructive hover:text-destructive">
                {deletingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              </Button>
            </>
          ) : (
            <>
              <Link to={`/material-order/${item.id}`}>
                <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Eye className="w-3.5 h-3.5" /><span className="hidden sm:inline">View</span></Button>
              </Link>
              {!isSalesRep && (
                <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={handleEditQuotePO} disabled={creatingPO}>
                  {creatingPO ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Edit className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">Edit</span>
                </Button>
              )}
            </>
          )}

          <button onClick={() => setExpanded(e => !e)} className="p-1 rounded hover:bg-muted transition-colors ml-1">
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div>
          <MaterialsTable materials={visibleMaterials} vendorMap={vendorMap} />
          {materials.length > 4 && (
            <div className="px-4 py-2 border-t bg-muted/10">
              <button className="text-xs text-primary hover:underline flex items-center gap-1" onClick={() => setExpanded(e => !e)}>
                <ChevronUp className="w-3.5 h-3.5" /> Show less
              </button>
            </div>
          )}
          {quoteComments?.length > 0 && (
            <div className="px-4 py-3 border-t bg-muted/10">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" /> Quote Discussion ({quoteComments.length})
              </p>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {quoteComments.map((c, i) => (
                  <div key={i} className="bg-white border rounded-md px-3 py-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-foreground">{c.author_name || c.author_email}</span>
                      <span className="text-xs text-muted-foreground">{c.created_date ? format(new Date(c.created_date), 'MMM d, h:mm a') : ''}</span>
                    </div>
                    <p className="text-xs text-foreground">{c.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* PO comments — for standalone directly, for quote-linked via linked PO */}
          {isStandalone && (
            <CommentsSection
              entityId={item.id}
              comments={item.comments || []}
              currentUser={currentUser}
              onSave={onSaveComments}
            />
          )}
          {!isStandalone && linkedPO && (
            <CommentsSection
              entityId={linkedPO.id}
              comments={linkedPO.comments || []}
              currentUser={currentUser}
              onSave={onSaveComments}
            />
          )}
        </div>
      )}
    </div>
  );
}

const PAGE_SIZE = 25;

export default function MaterialOrders() {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('All'); // All, Quote, Standalone
  const [filterStatus, setFilterStatus] = useState('All');
  const [sortBy, setSortBy] = useState('date_desc');
  const [page, setPage] = useState(1);
  const [showAllSoldJobs, setShowAllSoldJobs] = useState(false);
  const [sendDialogPO, setSendDialogPO] = useState(null);
  const sendDialogPORef = useRef(null);
  const [sendingEmail, setSendingEmail] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedArrivedPOs, setSelectedArrivedPOs] = useState(new Set());
  const [notifyingScheduling, setNotifyingScheduling] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isSalesRep = user?.role === 'user';

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isSalesRep) return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 500);
      return base44.entities.Quote.list('-created_date', 500);
    },
    enabled: !!user,
  });

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['allMaterials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const { data: materialOrders = [], isLoading: loadingPOs } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 200),
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['quoteReports-materialOrders'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  const { data: quoteComments = [] } = useQuery({
    queryKey: ['quoteComments-materialOrders'],
    queryFn: () => base44.entities.QuoteComment.list('-created_date', 2000),
  });

  const isLoading = loadingQuotes || loadingMaterials || loadingPOs;

  const vendorMap = useMemo(() => {
    const map = {};
    vendors.forEach(v => { map[v.id] = v; if (v.name) map[v.name] = v; });
    return map;
  }, [vendors]);

  const payment1ByQuote = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [quoteReports]);

  const quoteCommentsByQuote = useMemo(() => {
    const map = {};
    quoteComments.forEach(c => {
      if (!map[c.quote_id]) map[c.quote_id] = [];
      map[c.quote_id].push(c);
    });
    return map;
  }, [quoteComments]);

  const groupedMaterials = useMemo(() => {
    const groups = {};
    materials.forEach(m => {
      if (m.quote_id) {
        if (!groups[`q:${m.quote_id}`]) groups[`q:${m.quote_id}`] = [];
        groups[`q:${m.quote_id}`].push(m);
      }
      if (m.material_order_id) {
        if (!groups[`po:${m.material_order_id}`]) groups[`po:${m.material_order_id}`] = [];
        groups[`po:${m.material_order_id}`].push(m);
      }
    });
    return groups;
  }, [materials]);

  const quoteToPaymentByNumber = useMemo(() => {
    const map = {};
    quotes.forEach(q => { map[q.quote_number] = payment1ByQuote[q.id]; });
    return map;
  }, [quotes, payment1ByQuote]);

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.MaterialOrder.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Purchase order deleted');
    },
  });

  const updatePOStatus = async (poId, status) => {
    await base44.entities.MaterialOrder.update(poId, { status });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    toast.success('Status updated');
  };

  const updateQuoteStatus = async (quoteId, status) => {
    await base44.entities.Quote.update(quoteId, { status });
    queryClient.invalidateQueries({ queryKey: ['allQuotes', user?.email] });
    toast.success('Quote status updated');
  };

  const saveComments = async (poId, comments) => {
    await base44.entities.MaterialOrder.update(poId, { comments });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
  };

  // Build unified list
  const unifiedItems = useMemo(() => {
    const items = [];

    // Quote-linked orders
    quotes
      .filter(q => groupedMaterials[`q:${q.id}`]?.length > 0 && ['Sold', 'Sold Paid in Full'].includes(q.status))
      .forEach(q => {
        const matchPayment = showAllSoldJobs || (payment1ByQuote[q.id]?.payment_1_verified === true);
        if (!matchPayment) return;
        items.push({ ...q, _type: 'quote', _sortDate: q.created_date });
      });

    // Standalone POs
    if (!isSalesRep) {
      materialOrders.forEach(po => {
        const matchPayment = showAllSoldJobs || (quoteToPaymentByNumber[po.order_number]?.payment_1_verified === true);
        if (!matchPayment) return;
        items.push({ ...po, _type: 'standalone', _sortDate: po.created_date });
      });
    }

    return items;
  }, [quotes, materialOrders, groupedMaterials, payment1ByQuote, quoteToPaymentByNumber, showAllSoldJobs, isSalesRep]);

  const filteredItems = useMemo(() => {
    let list = unifiedItems.filter(item => {
      if (filterType !== 'All') {
        if (filterType === 'Quote' && item._type !== 'quote') return false;
        if (filterType === 'Standalone' && item._type !== 'standalone') return false;
      }
      if (filterStatus !== 'All' && item.status !== filterStatus) return false;
      if (search) {
        const q = search.toLowerCase();
        const num = item._type === 'quote' ? item.quote_number : item.order_number;
        if (
          !item.customer_name?.toLowerCase().includes(q) &&
          !num?.toLowerCase().includes(q) &&
          !item.store_name?.toLowerCase().includes(q) &&
          !item.sales_rep_name?.toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'date_desc') return new Date(b._sortDate) - new Date(a._sortDate);
      if (sortBy === 'date_asc') return new Date(a._sortDate) - new Date(b._sortDate);
      if (sortBy === 'customer_asc') return (a.customer_name || '').localeCompare(b.customer_name || '');
      if (sortBy === 'customer_desc') return (b.customer_name || '').localeCompare(a.customer_name || '');
      if (sortBy === 'total_desc') {
        const aT = (groupedMaterials[a._type === 'quote' ? `q:${a.id}` : `po:${a.id}`] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        const bT = (groupedMaterials[b._type === 'quote' ? `q:${b.id}` : `po:${b.id}`] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        return bT - aT;
      }
      return 0;
    });

    return list;
  }, [unifiedItems, filterType, filterStatus, search, sortBy, groupedMaterials]);

  const paginatedItems = useMemo(() => filteredItems.slice(0, page * PAGE_SIZE), [filteredItems, page]);
  const hasMore = filteredItems.length > paginatedItems.length;

  // Overdue deliveries
  const overdueDeliveryPOs = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return materialOrders.filter(po => {
      if (po.materials_arrived_date || !po.delivery_date) return false;
      const d = new Date(po.delivery_date); d.setHours(0, 0, 0, 0);
      return d < today;
    }).sort((a, b) => new Date(a.delivery_date) - new Date(b.delivery_date));
  }, [materialOrders]);

  const sendPOEmail = async (toEmail, ccEmails) => {
    const po = sendDialogPORef.current;
    if (!po) return;
    setSendDialogPO(null);
    setSendingEmail(po.id);
    try {
      const poMaterials = groupedMaterials[`po:${po.id}`] || [];
      const totalAmount = poMaterials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
      const materialsHtml = poMaterials.map((m, i) => `<tr style="background:${i%2===0?'#ffffff':'#f8f9fa'}"><td style="padding:8px 12px;border:1px solid #ddd">${m.quantity}</td><td style="padding:8px 12px;border:1px solid #ddd">${m.sku||'—'}</td><td style="padding:8px 12px;border:1px solid #ddd"><strong>${m.material}</strong>${m.description?`<br/><span style="color:#666;font-size:11px">${m.description}</span>`:''}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right">$${(m.total_allowance||0).toFixed(2)}</td></tr>`).join('');
      const body = `<p>Dear ${po.customer_name},</p><p>Please find your Purchase Order details below:</p><p><strong>PO Number:</strong> ${po.order_number}<br/><strong>Total Amount:</strong> $${totalAmount.toFixed(2)}</p><table style="width:100%;border-collapse:collapse">${materialsHtml}</table><p>Best regards,<br/>Tri Coast Renovations</p>`;
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      await base44.functions.invoke('sendEmail', { to: recipients, subject: `Purchase Order ${po.order_number} from Tri Coast Renovations`, body });
      toast.success(`PO sent to ${recipients.join(', ')}`);
    } catch { toast.error('Failed to send PO'); } finally { setSendingEmail(null); }
  };

  const exportCSV = () => {
    const headers = ['Type', 'Number', 'Customer', 'Store', 'Status', 'Material', 'SKU', 'Qty', 'Total Allowance'];
    const rows = [];
    filteredItems.forEach(item => {
      const mats = groupedMaterials[item._type === 'quote' ? `q:${item.id}` : `po:${item.id}`] || [];
      mats.forEach(m => {
        rows.push([item._type, item._type === 'quote' ? item.quote_number : item.order_number, item.customer_name, item.store_name, item.status, m.material, m.sku, m.quantity || 1, (m.total_allowance || 0).toFixed(2)]);
      });
    });
    const csv = [headers.map(h => `"${h}"`).join(','), ...rows.map(r => r.map(v => `"${v ?? ''}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `material-orders-${new Date().toISOString().split('T')[0]}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const notifySchedulingOfArrival = async () => {
    if (selectedArrivedPOs.size === 0) return;
    setNotifyingScheduling(true);
    try {
      const result = await base44.functions.invoke('notifySchedulingMaterialsArrived', { material_order_ids: Array.from(selectedArrivedPOs) });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      setSelectedArrivedPOs(new Set());
      toast.success(`Notified scheduling for ${result.data.notifiedCount} order${result.data.notifiedCount !== 1 ? 's' : ''}`);
    } catch { toast.error('Failed to notify scheduling'); } finally { setNotifyingScheduling(false); }
  };

  return (
    <div>
      {/* ETA Timeline */}
      {!isLoading && <MaterialETATimeline materials={materials} quotes={quotes} />}

      {/* Overdue Deliveries Banner */}
      {!isSalesRep && !isLoading && overdueDeliveryPOs.length > 0 && (
        <div className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-red-800">
                {overdueDeliveryPOs.length} overdue deliver{overdueDeliveryPOs.length !== 1 ? 'ies' : 'y'} — delivery date passed, not yet marked arrived
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {overdueDeliveryPOs.map(po => (
                  <Link key={po.id} to={`/material-order-edit/${po.id}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-100 border border-red-200 text-xs font-medium text-red-800 hover:bg-red-200 transition-colors">
                    <span className="font-semibold">{po.order_number}</span>
                    <span className="text-red-600">·</span>
                    <span>{po.customer_name}</span>
                    <span className="text-red-500">· was {format(new Date(po.delivery_date), 'MMM d')}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notify Scheduling Banner */}
      {selectedArrivedPOs.size > 0 && (
        <div className="mb-4 flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
          <span className="text-sm font-medium text-emerald-900">{selectedArrivedPOs.size} order{selectedArrivedPOs.size !== 1 ? 's' : ''} ready to notify</span>
          <Button size="sm" onClick={notifySchedulingOfArrival} disabled={notifyingScheduling} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
            {notifyingScheduling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
            {notifyingScheduling ? 'Notifying...' : 'Notify Scheduling'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedArrivedPOs(new Set())} className="text-muted-foreground">Clear</Button>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search customer, number, store..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <Select value={showAllSoldJobs ? 'all' : 'p1'} onValueChange={v => { setShowAllSoldJobs(v === 'all'); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="p1">P1 Verified Only</SelectItem>
              <SelectItem value="all">All Sold Jobs</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterType} onValueChange={v => { setFilterType(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Types</SelectItem>
              <SelectItem value="Quote">Quote</SelectItem>
              <SelectItem value="Standalone">Standalone PO</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={v => { setFilterStatus(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Status</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
              <SelectItem value="Sold Paid in Full">Sold Paid in Full</SelectItem>
              <SelectItem value="Incomplete">Incomplete</SelectItem>
              <SelectItem value="Complete">Complete</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-full sm:w-44">
              <ArrowUpDown className="w-3.5 h-3.5 mr-1.5 opacity-50" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Newest First</SelectItem>
              <SelectItem value="date_asc">Oldest First</SelectItem>
              <SelectItem value="customer_asc">Customer A–Z</SelectItem>
              <SelectItem value="customer_desc">Customer Z–A</SelectItem>
              <SelectItem value="total_desc">Highest Total</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={exportCSV} variant="outline" className="gap-2"><Download className="w-4 h-4" /> Export</Button>
          {!isSalesRep && (
            <Button onClick={() => navigate('/material-order-create')} className="gap-2"><Plus className="w-4 h-4" /> Create PO</Button>
          )}
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredItems.length === 0 ? (
        <Card className="p-12 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No material orders found</p>
        </Card>
      ) : (
        <>
          <div className="text-xs text-muted-foreground mb-3 px-1">{filteredItems.length} order{filteredItems.length !== 1 ? 's' : ''}</div>
          <div className="space-y-2">
            {paginatedItems.map(item => {
              const matKey = item._type === 'quote' ? `q:${item.id}` : `po:${item.id}`;
              const itemMaterials = groupedMaterials[matKey] || [];
              const quoteReport = item._type === 'quote' ? payment1ByQuote[item.id] : quoteToPaymentByNumber[item.order_number] ? payment1ByQuote[Object.keys(payment1ByQuote).find(k => quotes.find(q => q.id === k)?.quote_number === item.order_number)] : null;
              return (
                <UnifiedOrderCard
                  key={`${item._type}-${item.id}`}
                  item={item}
                  materials={itemMaterials}
                  vendorMap={vendorMap}
                  currentUser={user}
                  onSaveComments={saveComments}
                  isSalesRep={isSalesRep}
                  quoteReport={item._type === 'quote' ? payment1ByQuote[item.id] : null}
                  quoteComments={item._type === 'quote' ? (quoteCommentsByQuote[item.id] || []) : []}
                  onQuoteStatusChange={updateQuoteStatus}
                  materialOrders={materialOrders}
                  onSendPO={(po) => { sendDialogPORef.current = po; setSendDialogPO(po); }}
                  onDeletePO={async (id) => { setDeletingId(id); await deleteMutation.mutateAsync(id); setDeletingId(null); }}
                  sendingEmail={sendingEmail}
                  deletingId={deletingId}
                  onStatusChange={updatePOStatus}
                />
              );
            })}
          </div>
          {hasMore && (
            <div className="flex justify-center mt-6">
              <Button variant="outline" onClick={() => setPage(p => p + 1)}>
                Load More ({filteredItems.length - paginatedItems.length} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      <SendPODialog
        open={!!sendDialogPO}
        onClose={() => setSendDialogPO(null)}
        onSend={sendPOEmail}
        sending={!!sendingEmail}
        defaultEmail={sendDialogPO?.customer_email || ''}
        poNumber={sendDialogPO?.order_number || ''}
      />
    </div>
  );
}