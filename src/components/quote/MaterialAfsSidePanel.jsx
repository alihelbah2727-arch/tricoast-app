import React, { useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { X, GitBranch, ArrowRight, FileText, ChevronDown, ChevronRight, Trash2, Lock } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import AfsConfiguratorPanel from '@/components/quote/AfsConfiguratorPanel';
import AfsPanelErrorBoundary from '@/components/quote/AfsPanelErrorBoundary';
import { useAfsLabels } from '@/lib/i18n/afsFr';

const C = {
  slate: '#0f172a',
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  emerald: '#10b981',
  amber: '#f59e0b',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

/**
 * Consolidated Material AFS side panel — the quick-action workspace for both
 * AFS adjustments and customer Add-Ons. Replaces the two AFS buttons + the
 * standalone AFS Configurator drawer entry point in the Materials section.
 *
 * Layout:
 *   1. AFS Summary       — current AFS add-on total + Configure AFS (opens the
 *                          existing AfsConfiguratorPanel, fully reused)
 *   2. Add-Ons          — list existing add-ons (View/Edit) + inline "+ Create
 *                          Add-On" full editor + "Credit / Add-on from Parent"
 *   3. AFS / Material    — folded into the AFS Summary section's Configure action
 */
export default function MaterialAfsSidePanel({ open, onClose, quoteId, parentQuote, sourceMaterialItems, onSaved, addonId }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const tx = useAfsLabels();
  // Landing state follows the layout documented above: the panel opens on the
  // AFS Summary / Add-Ons view, and the configurator opens on demand. Only an
  // explicit add-on target (the "Edit AFS Add-on" action and the add-on quote's
  // "Update AFS" button, which both pass addonId) skips straight to the
  // configurator — previously the configurator always opened first, which left
  // the AFS Summary, Current AFS total, add-on quote link and the Add-Ons
  // list (with its cancel action) unreachable from the parent quote.
  const [afsConfigOpen, setAfsConfigOpen] = useState(!!addonId);
  const [addonsExpanded, setAddonsExpanded] = useState(true);
  // When the existing AFS is sold & locked, a rep can still start a NEW AFS
  // add-on against the original contract. forceCreate re-opens the configurator
  // fresh (create mode, no existing add-on) so the locked one stays untouched.
  const [forceCreate, setForceCreate] = useState(false);

  // Distinguish an intentional backdrop click from a text-selection drag that
  // began inside the panel and was dragged off-screen. When mousedown lands on
  // the backdrop itself, the subsequent click is a real dismiss; when mousedown
  // landed inside the panel (a selection drag), we suppress the close so the
  // panel stays open and the selection completes.
  const mouseDownOnBackdrop = useRef(false);
  const handleBackdropMouseDown = (e) => {
    mouseDownOnBackdrop.current = (e.target === e.currentTarget);
  };
  const handleBackdropClick = (e) => {
    // A selection drag that started inside the panel should not close it.
    if (!mouseDownOnBackdrop.current) return;
    if (window.getSelection && window.getSelection().toString()) {
      mouseDownOnBackdrop.current = false;
      return;
    }
    onClose();
  };

  // All child quotes of this parent — AFS add-ons (renovation_type === 'AFS Add-on')
  // are distinct from customer Add-Ons (everything else with a parent_quote_id).
  const { data: childAddOns = [] } = useQuery({
    queryKey: ['childAddOnQuotes', quoteId],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: quoteId }),
    enabled: !!quoteId && quoteId !== 'new' && open,
  });

  const afsAddOns = useMemo(
    () => (childAddOns || []).filter(a => a.renovation_type === 'AFS Add-on' && !a.is_deleted),
    [childAddOns]
  );
  // Prefer the add-on named by the caller (the "Edit AFS Add-on" action on an
  // add-on preview passes addonId) so the configurator opens in update mode for
  // that specific add-on; without one, fall back to the most recently created.
  const existingAfsAddOn = afsAddOns.length
    ? (() => {
        if (addonId) {
          const match = afsAddOns.find(a => a.id === addonId);
          if (match) return match;
        }
        return afsAddOns.reduce((latest, a) => (new Date(a.created_date) > new Date(latest.created_date) ? a : latest));
      })()
    : null;

  // Sold state: the AFS add-on is Sold or Sold Paid in Full. Shown to everyone
  // (incl. admins) so the locked notice + "Create New AFS" button surface for
  // all roles. `afsLocked` additionally disables editing for non-admins.
  const afsSold = !!existingAfsAddOn
    && ['Sold', 'Sold Paid in Full'].includes(existingAfsAddOn.status);
  const afsLocked = afsSold && user?.role !== 'admin';
  const customerAddOns = useMemo(
    () => (childAddOns || [])
      .filter(a => a.renovation_type !== 'AFS Add-on')
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
    [childAddOns]
  );

  // Combined list for the Add-ons dropdown — includes AFS add-ons so a created
  // AFS shows up alongside customer add-ons. AFS rows are badged so the two
  // kinds stay distinguishable.
  const allAddOns = useMemo(
    () => [...afsAddOns, ...customerAddOns]
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
    [afsAddOns, customerAddOns]
  );

  const afsTotal = afsAddOns.reduce((sum, a) => sum + (a.total || 0), 0);
  const addOnsTotal = customerAddOns.reduce((sum, a) => sum + (a.total || 0), 0);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quoteId] });
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
  };

  // When the user closes the AFS configurator for an existing AFS add-on (not
  // a force-create of a new one), take them to the AFS add-on's Quote Builder
  // instead of leaving them on the parent quote.
  const handleConfiguratorClose = () => {
    const wasForceCreate = forceCreate;
    setAfsConfigOpen(false);
    setForceCreate(false);
    if (existingAfsAddOn && !wasForceCreate) {
      navigate(`/quote/${existingAfsAddOn.id}`);
      onClose?.();
    }
  };

  const [deletingId, setDeletingId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const handleDelete = async (addOn) => {
    if (busyId) return;
    setDeletingId(addOn.id);
  };

  const confirmDelete = async (addOn) => {
    setBusyId(addOn.id);
    try {
      // Remove the add-on's child line items first, then the add-on quote itself.
      await base44.entities.ServiceLineItem.deleteMany({ quote_id: addOn.id }).catch(() => {});
      await base44.entities.MaterialLineItem.deleteMany({ quote_id: addOn.id }).catch(() => {});
      const atts = await base44.entities.QuoteAttachment.filter({ quote_id: addOn.id }).catch(() => []);
      await Promise.all((atts || []).map(a => base44.entities.QuoteAttachment.delete(a.id).catch(() => {})));
      await base44.entities.Quote.delete(addOn.id);
      // Purge the AFS configurator's local draft for the parent quote so the
      // "what changed" preview doesn't re-hydrate stale added/removed rows after
      // the add-on (and its line items) are gone — otherwise the parent's AFS
      // config panel keeps showing the deleted add-on's changes.
      if (addOn.renovation_type === 'AFS Add-on') {
        try { localStorage.removeItem(`afs-configurator-draft-${quoteId}`); } catch (e) { /* ignore */ }
      }
      refresh();
    } catch (e) {
      alert(tx('Failed to delete add-on: ') + (e?.message || tx('Unknown error')));
    } finally {
      setBusyId(null);
      setDeletingId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end"
      style={{ background: 'rgba(15,23,42,0.45)' }}
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div
        className="h-full flex flex-col shadow-2xl w-[94vw] md:w-[50vw] md:min-w-[640px] max-w-[94vw]"
        style={{ background: C.white, borderLeft: `1px solid ${C.border}` }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header — hidden while the inline AFS Configurator is open, which
            renders its own header (with the live totals) so we don't double up. */}
        {!afsConfigOpen && (
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: C.border, background: C.slate }}>
            <div>
              <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>{tx('Material AFS')}</div>
              <div className="text-base font-semibold" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {parentQuote?.customer_name || '—'} · <span className="font-mono">{parentQuote?.quote_number || ''}</span>
              </div>
            </div>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className={`flex-1 ${afsConfigOpen ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {afsConfigOpen ? (
            <AfsPanelErrorBoundary quoteId={quoteId} onClose={handleConfiguratorClose}>
              <AfsConfiguratorPanel
                inline
                open={afsConfigOpen}
                onClose={handleConfiguratorClose}
                quoteId={quoteId}
                parentQuote={parentQuote}
                mode={forceCreate ? 'create' : (existingAfsAddOn ? 'update' : 'create')}
                existingAfsAddOn={forceCreate ? null : existingAfsAddOn}
                sourceMaterialItems={sourceMaterialItems}
                onCreateNewAfs={afsSold ? () => { setForceCreate(true); setAfsConfigOpen(true); } : undefined}
                onSaved={(data) => { setAfsConfigOpen(false); setForceCreate(false); refresh(); onSaved?.(data); }}
              />
            </AfsPanelErrorBoundary>
          ) : (
            <>
              {/* 1. AFS Summary */}
              <section className="px-5 py-4 border-b" style={{ borderColor: C.border, background: C.subtle }}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs uppercase tracking-wide font-semibold" style={{ color: C.textSecondary }}>{tx('AFS Summary')}</h3>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>{tx('Current AFS')}</div>
                    <div className="text-xl font-semibold" style={{ color: afsTotal < 0 ? C.amberBadgeText : C.textPrimary, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                      ${Math.abs(afsTotal).toFixed(2)}{afsTotal < 0 ? tx(' (credit)') : ''}
                    </div>
                  </div>
                  {existingAfsAddOn && (
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>{tx('AFS Add-on')}</div>
                      <button className="text-xs font-mono text-primary hover:underline" onClick={() => navigate(`/quote/${existingAfsAddOn.id}`)}>
                        {existingAfsAddOn.quote_number}
                      </button>
                    </div>
                  )}
                </div>
                {!existingAfsAddOn && (
                  <p className="text-xs mt-2" style={{ color: C.textSecondary }}>
                    {tx('No AFS adjustments yet. Click')} <strong>{tx('Configure AFS')}</strong> {tx('to capture price-after-signing adjustments against the original material lines.')}
                  </p>
                )}
                {afsSold && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px]" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#b91c1c' }}>
                      <Lock className="w-3 h-3 shrink-0" />
                      {tx('AFS contract is sold and locked — admins can still edit.')}
                    </div>
                    <Button
                      onClick={() => { setForceCreate(true); setAfsConfigOpen(true); }}
                      className="w-full h-9 text-xs font-semibold gap-1.5"
                      style={{ background: C.emerald, color: C.white, borderRadius: 6 }}
                    >
                      <GitBranch className="w-3.5 h-3.5" /> {tx('Create New AFS Add-on')}
                    </Button>
                  </div>
                )}
              </section>

              {/* 2. Add-Ons */}
              <section className="px-5 py-4 border-b" style={{ borderColor: C.border }}>
                <div className="flex items-center justify-between mb-3">
                  <button className="flex items-center gap-1.5" onClick={() => setAddonsExpanded(v => !v)}>
                    {addonsExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                    <h3 className="text-xs uppercase tracking-wide font-semibold" style={{ color: C.textSecondary }}>{tx('Add-Ons')}</h3>
                    <span className="text-xs text-muted-foreground">({allAddOns.length})</span>
                  </button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={afsLocked}
                    onClick={() => {
                      if (afsLocked) {
                        toast.error(tx('AFS contract is sold and locked — admins can still edit'));
                        return;
                      }
                      setAfsConfigOpen(true);
                    }}
                    className="gap-1.5 h-8"
                    title={afsLocked ? tx('AFS contract is sold and locked — admins can still edit') : undefined}
                  >
                    {afsLocked ? <Lock className="w-3.5 h-3.5" /> : <GitBranch className="w-3.5 h-3.5" />}
                    {existingAfsAddOn ? (afsLocked ? tx('AFS Locked') : tx('Update AFS')) : tx('Configure AFS')}
                  </Button>
                </div>

                {addOnsTotal > 0 && (
                  <div className="mb-3 text-xs" style={{ color: C.textSecondary }}>
                    {tx('Add-ons subtotal:')} <strong style={{ color: C.textPrimary }}>${addOnsTotal.toFixed(2)}</strong>
                  </div>
                )}

                {addonsExpanded && (
                  <div className="space-y-1.5">
                    {allAddOns.length === 0 ? (
                      <p className="text-xs py-3 text-center" style={{ color: C.textSecondary }}>{tx('No add-ons yet.')}</p>
                    ) : allAddOns.map((a, i) => (
                      deletingId === a.id ? (
                        <div key={a.id} className="p-3 rounded-md border border-red-200 bg-red-50">
                          <div className="text-sm font-medium text-red-800 mb-2">{tx('Delete this add-on?')}</div>
                          <div className="text-xs text-red-700 mb-3">
                            <span className="font-mono">{a.quote_number}</span> — {tx(a.quote_label || 'Untitled')} · ${' '}
                            {(a.total || 0).toFixed(2)}{tx('. This permanently removes the add-on quote and all its line items.')}
                          </div>
                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="destructive" className="h-8 text-xs" disabled={busyId === a.id} onClick={() => confirmDelete(a)}>
                              {busyId === a.id ? tx('Deleting…') : tx('Yes, delete')}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-8 text-xs" disabled={busyId === a.id} onClick={() => setDeletingId(null)}>
                              {tx('Cancel')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div key={a.id} className="flex items-center gap-3 p-2.5 rounded-md border" style={{ borderColor: C.border, background: C.white }}>
                          <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>{i + 1}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <div className="text-sm font-medium truncate" style={{ color: C.textPrimary }}>{a.quote_label || a.quote_number}</div>
                              {a.renovation_type === 'AFS Add-on' && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                                  <GitBranch className="w-3 h-3" /> AFS
                                </span>
                              )}
                            </div>
                            <div className="text-xs" style={{ color: C.textSecondary }}>
                              <span className="font-mono">{a.quote_number}</span> · {a.status}
                            </div>
                          </div>
                          <div className="text-sm font-semibold" style={{ color: C.textPrimary }}>${(a.total || 0).toFixed(2)}</div>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="sm" className="h-8 px-2 gap-1 text-xs" onClick={() => navigate(`/quote/${a.id}`)} title={tx('View')}>
                              <FileText className="w-3.5 h-3.5" /> {tx('View')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 gap-1 text-xs text-red-600 hover:bg-red-50"
                              disabled={busyId === a.id}
                              onClick={() => handleDelete(a)}
                              title={tx('Delete add-on')}
                            >
                              {busyId === a.id ? (
                                <span className="w-3.5 h-3.5 border-2 border-red-300 border-t-red-600 rounded-full animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              {tx('Delete')}
                            </Button>
                          </div>
                        </div>
                      )
                    ))}
                  </div>
                )}
              </section>

              {/* 3. AFS / Material details — entry via Configure AFS above */}
              <section className="px-5 py-4">
                <h3 className="text-xs uppercase tracking-wide font-semibold mb-2" style={{ color: C.textSecondary }}>{tx('AFS / Material Details')}</h3>
                <p className="text-xs" style={{ color: C.textSecondary }}>
                  {tx('AFS (price-after-signing) adjustments are managed in the AFS Configurator, which mirrors the original material lines and computes per-line deltas. Use')} <strong>{tx('Configure AFS')}</strong> {tx('above to open it.')}
                </p>
                <div className="mt-2 flex items-center gap-2 text-xs" style={{ color: C.textSecondary }}>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>{tx('Customer Add-Ons are separate from AFS adjustments — they are new charges, not price corrections.')}</span>
                </div>
              </section>
            </>
          )}
        </div>

      </div>
    </div>
  );
}