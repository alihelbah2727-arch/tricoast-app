import React, { useState, useRef } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Hammer, Loader2, Plus, Trash2, Save, ExternalLink, CheckCircle2, Mail, Sparkles, FileText, MapPin, MessageSquarePlus, Wrench, User, ArrowDownAZ, Bot } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatQuoteFullAddress } from '@/lib/formatQuoteAddress';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import SendRoughMaterialsEmailDialog from '@/components/roughmaterials/SendRoughMaterialsEmailDialog';
import InlineRoughMaterialGenerator from '@/components/roughmaterials/InlineRoughMaterialGenerator';
import PMScopeAddOnViewer from '@/components/pm/tree/PMScopeAddOnViewer';
import ConfidenceReasonRow from '@/components/roughmaterials/ConfidenceReasonRow';
import RoughMaterialNamePicker from '@/components/roughmaterials/RoughMaterialNamePicker';
import SendDiscussionNoteDialog from '@/components/roughmaterials/SendDiscussionNoteDialog';
import RoughMaterialsAgentChat from '@/components/roughmaterials/RoughMaterialsAgentChat';
import ResizeDivider from '@/components/scheduling/ResizeDivider';

const MIN_SCOPE_WIDTH = 280;
const MIN_ITEMS_WIDTH = 360;
const DEFAULT_SCOPE_WIDTH = 460;
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';

export default function RoughMaterialsEditModal({ quote, open, onClose, childQuotes = [] }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [saving, setSaving] = useState(null); // item id being saved
  const [deleting, setDeleting] = useState(null);
  const [resorting, setResorting] = useState(false);
  const [localItems, setLocalItems] = useState(null); // null = use query data
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [scopeViewerOpen, setScopeViewerOpen] = useState(false); // inline side panel
  const [showNote, setShowNote] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [scopeWidth, setScopeWidth] = useState(DEFAULT_SCOPE_WIDTH); // px width of the inline side panel
  const rowRef = useRef(null);

  const resizeScopePane = (nextWidth, rowWidth) => {
    const max = Math.max(MIN_SCOPE_WIDTH, rowWidth - MIN_ITEMS_WIDTH);
    setScopeWidth(Math.min(Math.max(Math.round(nextWidth), MIN_SCOPE_WIDTH), max));
  };

  const { data: roughLists = [], isLoading: loadingLists } = useQuery({
    queryKey: ['roughMaterialLists', quote?.quote_number],
    queryFn: () => base44.entities.RoughMaterialList.filter({ quote_number: quote.quote_number }),
    enabled: open && !!quote?.quote_number,
  });

  const latestList = [...roughLists].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];

  React.useEffect(() => { setLocalItems(null); }, [latestList?.id]);

  const { data: fetchedItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['roughMaterialItems', latestList?.id],
    queryFn: async () => {
      const fetched = await base44.entities.RoughMaterialItem.filter({ list_id: latestList.id }, 'sort_order', 500);
      // Stable order: by sort_order, ties broken by creation time
      const items = [...fetched].sort((a, b) =>
        (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) ||
        new Date(a.created_date) - new Date(b.created_date)
      );
      // Only seed local rows on first load so a save never reshuffles or overwrites in-progress edits
      setLocalItems(prev => prev ?? items);
      return items;
    },
    enabled: !!latestList?.id,
  });

  // Instruction proposals the RM Agent drafted from this list's chat and the PM
  // has not confirmed yet (shown as a badge on the RM Agent button).
  const { data: proposalCount = 0 } = useQuery({
    queryKey: ['roughMaterialInstructionProposalCount', latestList?.id],
    queryFn: async () => {
      const rows = await base44.entities.RoughMaterialInstruction.filter(
        { list_id: latestList.id, status: 'Proposed' }, '-created_date', 50
      );
      return rows.length;
    },
    enabled: open && !!latestList?.id,
  });

  const { data: validation } = useQuery({
    queryKey: ['roughMaterialValidation', latestList?.id],
    queryFn: () => base44.functions.invoke('validateRoughMaterials', { list_id: latestList.id }).catch(() => null),
    enabled: !!latestList?.id && (fetchedItems.length > 0),
  });

  const items = localItems ?? fetchedItems;

  // Refresh the Advisor's shared list + item caches after any PM Hub change
  const syncAdvisor = (listId = latestList?.id) => {
    queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
    if (listId) {
      queryClient.invalidateQueries({ queryKey: ['roughMaterialList', listId] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', listId] });
    }
  };

  const updateLocal = (id, field, value) => {
    setLocalItems(prev => (prev ?? fetchedItems).map(item =>
      item.id === id ? { ...item, [field]: value } : item
    ));
  };

  const saveItem = async (item) => {
    setSaving(item.id);
    try {
      await base44.entities.RoughMaterialItem.update(item.id, {
        description: item.description,
        sku: item.sku,
        store_qty: Number(item.store_qty) || 0,
        shop_qty: Number(item.shop_qty) || 0,
        unit: item.unit,
        unit_price: Number(item.unit_price) || 0,
        colour: item.colour,
        notes: item.notes,
        sort_order: Number(item.sort_order) || 0,
      });
      syncAdvisor();
      toast.success('Item saved');
    } catch {
      toast.error('Failed to save item');
    }
    setSaving(null);
  };

  const deleteItem = async (item) => {
    setDeleting(item.id);
    try {
      await base44.entities.RoughMaterialItem.delete(item.id);
      setLocalItems(prev => (prev ?? fetchedItems).filter(i => i.id !== item.id));
      syncAdvisor();
    } catch {
      toast.error('Failed to delete item');
    }
    setDeleting(null);
  };

  const approveList = async () => {
    if (!latestList?.id) return;
    setApproving(true);
    try {
      const lowCount = validation?.lowConfidenceCount || 0;
      const failedRules = (validation?.rules || []).filter(r => r.status === 'fail').length;
      if ((lowCount > 0 || failedRules > 0) && latestList.status !== 'approved') {
        const ok = window.confirm(
          `This list has ${lowCount} low-confidence item(s) and ${failedRules} failing validation rule(s). Approve anyway?`
        );
        if (!ok) { setApproving(false); return; }
      }
      const r = await base44.functions.invoke('captureRoughMaterialLearnings', {
        list_id: latestList.id,
        approve: latestList.status !== 'approved',
      });
      const res = r?.data || r;
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
      syncAdvisor();
      if (res?.learnings_disabled) {
        toast.success('Approved');
      } else if (res?.note) {
        toast.success(`Learnings captured — ${res.changes} correction(s) saved to the advisor's memory`);
      } else {
        toast.success('Approved — no changes to learn from');
      }
      setApproved(true);
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.response?.data?.details || e?.message || 'Failed to approve');
    }
    setApproving(false);
  };

  const addItem = async () => {
    if (!latestList?.id) return;
    const nextOrder = Math.max(0, ...items.map(i => Number(i.sort_order) || 0)) + 1;
    const newItem = { list_id: latestList.id, description: 'New Item', store_qty: 0, shop_qty: 0, unit_price: 0, sort_order: nextOrder };
    const created = await base44.entities.RoughMaterialItem.create(newItem);
    setLocalItems(prev => [...(prev ?? fetchedItems), created]);
    syncAdvisor();
  };

  /**
   * Manual re-sort: puts the rows in description order (A→Z, numbers read as
   * numbers, blank descriptions last) and persists the new position so the
   * order sticks for the email, the exports and the Advisor. Nothing reorders
   * on its own — a newly added row stays where it landed until this is pressed.
   */
  const resortItems = async () => {
    if (items.length < 2) return;
    const describe = (item) => String(item.description || '').trim();
    const sorted = [...items].sort((a, b) => {
      const aText = describe(a);
      const bText = describe(b);
      if (!aText && !bText) return 0;
      if (!aText) return 1;
      if (!bText) return -1;
      return aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' });
    });
    if (sorted.every((item, i) => item.id === items[i].id)) {
      toast.info('Already in order');
      return;
    }
    const renumbered = sorted.map((item, i) => ({ ...item, sort_order: i + 1 }));
    setResorting(true);
    setLocalItems(renumbered);
    try {
      await base44.entities.RoughMaterialItem.bulkUpdate(
        renumbered.filter(item => item.id).map(item => ({ id: item.id, sort_order: item.sort_order }))
      );
      syncAdvisor();
      toast.success('List re-sorted and saved');
    } catch {
      setLocalItems(prev => prev ?? fetchedItems);
      toast.error('Could not save the new order');
    }
    setResorting(false);
  };

  const totalAmount = items.reduce((sum, item) => {
    const qty = (Number(item.store_qty) || 0) + (Number(item.shop_qty) || 0);
    return sum + qty * (Number(item.unit_price) || 0);
  }, 0);

  const isLoading = loadingLists || loadingItems;
  // The panel is fully usable without a list — only the list area falls back to
  // the generator until rough materials exist for this job.
  const listNeedsGeneration = !latestList || (latestList.manual_approval && fetchedItems.length === 0);
  const fullAddress = formatQuoteFullAddress(quote);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            <Hammer className="w-5 h-5 text-amber-600" />
            Rough Materials — {quote?.customer_name}
            {quote?.sales_rep_name && (
              <span className="text-sm font-normal text-muted-foreground inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                {quote.sales_rep_name}
              </span>
            )}
            <span className="text-sm font-normal text-muted-foreground ml-1">{quote?.quote_number}</span>
            <div className="ml-auto flex items-center gap-1.5">
              {latestList && (
                <Button
                  variant={chatOpen ? 'secondary' : 'outline'}
                  size="sm"
                  className={`h-8 gap-1.5 text-xs ${chatOpen ? '' : 'text-amber-700 border-amber-200 hover:bg-amber-50'}`}
                  onClick={() => setChatOpen(v => !v)}
                >
                  <Bot className="w-3.5 h-3.5" /> {chatOpen ? 'Hide RM Agent' : 'RM Agent'}
                  {proposalCount > 0 && (
                    <span
                      title={`${proposalCount} proposed instruction${proposalCount === 1 ? '' : 's'} waiting for your confirmation`}
                      className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white"
                    >
                      <Sparkles className="w-2.5 h-2.5" /> {proposalCount}
                    </span>
                  )}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setShowNote(true)}
              >
                <MessageSquarePlus className="w-3.5 h-3.5" /> Discussion Note
              </Button>
              {scopeViewerOpen && (
                <button
                  onClick={() => setScopeViewerOpen(false)}
                  className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 border rounded-md px-2 py-1"
                >
                  ✕ Hide Scope
                </button>
              )}
            </div>
          </DialogTitle>
          {(quote?.renovation_type || fullAddress) && (
            <p className="flex items-center gap-1.5 flex-wrap text-left text-xs text-muted-foreground justify-center sm:justify-start">
              {quote?.renovation_type && (
                <>
                  <Wrench className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span className="font-medium text-foreground">{quote.renovation_type}</span>
                </>
              )}
              {quote?.renovation_type && fullAddress && <span>·</span>}
              {fullAddress && (
                <>
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{fullAddress}</span>
                </>
              )}
            </p>
          )}
        </DialogHeader>

        <div className="flex-1 min-h-0 flex">
          {isLoading ? (
            <div className="flex justify-center py-12 w-full">
              <div className="w-7 h-7 border-2 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <div ref={rowRef} className="flex gap-3 w-full min-h-0">
              <div className="flex-1 min-w-0 flex flex-col overflow-y-auto pr-1">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs text-muted-foreground">
                    {listNeedsGeneration
                      ? 'No rough materials list yet'
                      : `${items.length} items · Generated ${new Date(latestList.created_date).toLocaleDateString()}`}
                  </p>
                  <div className="flex items-center gap-1.5">
                    {!listNeedsGeneration && items.length > 1 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5 text-xs"
                        onClick={resortItems}
                        disabled={resorting}
                        title="Put the list in A–Z order by description and save it"
                      >
                        {resorting
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : <ArrowDownAZ className="w-3.5 h-3.5" />} Re-sort A–Z
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => setScopeViewerOpen(v => !v)}
                    >
                      <FileText className="w-3.5 h-3.5" /> {scopeViewerOpen ? 'Hide Scope' : 'Scope & Attachments'}
                    </Button>
                    {latestList && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-xs text-amber-700 hover:bg-amber-50"
                        onClick={() => { onClose(); navigate(`/rough-materials-advisor?list=${latestList.id}`); }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open in Advisor
                      </Button>
                    )}
                  </div>
                </div>

                {listNeedsGeneration ? (
                  <InlineRoughMaterialGenerator
                    quote={quote}
                    onGenerated={() => {
                      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote?.quote_number] });
                      syncAdvisor(null);
                    }}
                  />
                ) : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium min-w-[180px]">Description</th>
                        <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium w-40 min-w-[10rem]">SKU</th>
                        <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium w-20">Store Qty</th>
                        <th className="text-center py-2 px-2 text-xs text-muted-foreground font-medium w-20">Shop Qty</th>
                        <th className="text-left py-2 px-2 text-xs text-muted-foreground font-medium w-20">Unit</th>
                        <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium w-24">Unit Price</th>
                        <th className="text-right py-2 px-2 text-xs text-muted-foreground font-medium w-24">Total</th>
                        <th className="w-20"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, i) => {
                        const qty = (Number(item.store_qty) || 0) + (Number(item.shop_qty) || 0);
                        const rowTotal = qty * (Number(item.unit_price) || 0);
                        return (
                          <React.Fragment key={item.id || i}>
                          <tr className={`border-b border-border/50 ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
                            <td className="py-1.5 px-2">
                              <RoughMaterialNamePicker
                                value={item.description}
                                onTextChange={v => updateLocal(item.id, 'description', v)}
                                onPick={c => setLocalItems(prev => (prev ?? fetchedItems).map(it =>
                                  it.id === item.id ? { ...it, description: c.name, sku: c.sku, ...(c.unit_price > 0 ? { unit_price: c.unit_price } : {}) } : it
                                ))}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <Input
                                value={item.sku || ''}
                                onChange={e => updateLocal(item.id, 'sku', e.target.value)}
                                className="h-7 text-xs font-mono"
                                placeholder="SKU"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <Input
                                type="number"
                                value={item.store_qty ?? 0}
                                onChange={e => updateLocal(item.id, 'store_qty', e.target.value)}
                                className="h-7 text-xs text-center"
                                min="0"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <Input
                                type="number"
                                value={item.shop_qty ?? 0}
                                onChange={e => updateLocal(item.id, 'shop_qty', e.target.value)}
                                className="h-7 text-xs text-center"
                                min="0"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <Input
                                value={item.unit || ''}
                                onChange={e => updateLocal(item.id, 'unit', e.target.value)}
                                className="h-7 text-xs"
                                placeholder="ea"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <Input
                                type="number"
                                value={item.unit_price ?? 0}
                                onChange={e => updateLocal(item.id, 'unit_price', e.target.value)}
                                className="h-7 text-xs text-right"
                                min="0"
                                step="0.01"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right text-xs font-semibold text-muted-foreground">
                              {rowTotal > 0 ? formatCurrency(rowTotal) : '—'}
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1 justify-end">
                                <button
                                  onClick={() => saveItem(item)}
                                  disabled={saving === item.id}
                                  className="p-1 rounded hover:bg-emerald-50 text-emerald-600 hover:text-emerald-700 disabled:opacity-40"
                                  title="Save"
                                >
                                  {saving === item.id
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Save className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  onClick={() => deleteItem(item)}
                                  disabled={deleting === item.id}
                                  className="p-1 rounded hover:bg-red-50 text-red-500 hover:text-red-700 disabled:opacity-40"
                                  title="Delete"
                                >
                                  {deleting === item.id
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Trash2 className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </td>
                          </tr>
                          <ConfidenceReasonRow item={item} />
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    {totalAmount > 0 && (
                      <tfoot>
                        <tr className="border-t border-border bg-muted/30">
                          <td colSpan={6} className="py-2 px-2 text-sm font-semibold text-right">Total</td>
                          <td className="py-2 px-2 text-right font-bold">{formatCurrency(totalAmount)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4 gap-2 text-xs"
                  onClick={addItem}
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </Button>
                </>
                )}
              </div>

              {scopeViewerOpen && (
                <ResizeDivider
                  getBounds={() => rowRef.current?.getBoundingClientRect()}
                  onResize={resizeScopePane}
                />
              )}

              {scopeViewerOpen && (
                <aside
                  style={{ width: scopeWidth }}
                  className="shrink-0 flex flex-col min-h-0 pl-1"
                >
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Scope & Attachments</p>
                    <button onClick={() => setScopeViewerOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">✕</button>
                  </div>
                  <PMScopeAddOnViewer quote={quote} childQuotes={childQuotes} />
                </aside>
              )}

              {chatOpen && latestList && (
                <aside className="shrink-0 w-[340px] max-w-[40vw] flex flex-col min-h-0 pl-3 border-l">
                  <RoughMaterialsAgentChat
                    quote={quote}
                    listId={latestList.id}
                    itemCount={items.length}
                    total={totalAmount}
                    lowCount={items.filter(i => i.confidence === 'low').length}
                  />
                </aside>
              )}
            </div>
          )}
        </div>

        <div className="border-t pt-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {latestList && (
              approved || latestList.status === 'approved' ? (
                <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> Approved
                </span>
              ) : (
                <Button
                  onClick={approveList}
                  disabled={approving}
                  className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {approving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {latestList.status === 'approved' ? 'Capture Learnings' : 'Approve & Save'}
                </Button>
              )
            )}
            {latestList && items.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setEmailDialogOpen(true)}
              >
                <Mail className="w-3.5 h-3.5" /> Send
              </Button>
            )}
          </div>
          <Button variant="outline" onClick={onClose}>Done</Button>
        </div>

        {latestList && (
          <SendRoughMaterialsEmailDialog
            open={emailDialogOpen}
            onOpenChange={setEmailDialogOpen}
            list={latestList}
            items={items}
          />
        )}

        {quote?.id && (
          <SendDiscussionNoteDialog
            quoteId={quote.id}
            quoteLabel={`${quote.quote_number || ''} · ${quote.customer_name || ''}`.trim().replace(/^·\s*/, '')}
            open={showNote}
            onClose={() => setShowNote(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}