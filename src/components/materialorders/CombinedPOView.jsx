import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Send, Sparkles, RefreshCw, ClipboardList, Hammer, Wrench } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import SendMaterialRow from '@/components/materialorders/SendMaterialRow';
import BulkSourceBar from '@/components/materialorders/BulkSourceBar';
import SendRoughMaterialRow from '@/components/quote/SendRoughMaterialRow';
import MaterialOrderEditTab from '@/components/materialorders/MaterialOrderEditTab';
import SentOnlineEtaCard from '@/components/materialorders/SentOnlineEtaCard';

function SectionHeader({ icon: Icon, title, count, tone, children }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
      <div className="flex items-center gap-2.5">
        <div className={`p-2 rounded-lg ${tone}`}><Icon className="w-4 h-4" /></div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {count != null && <span className="text-xs text-muted-foreground">{count} item{count !== 1 ? 's' : ''}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * Purchasing-only "Combined PO" screen: HD Quotes + Finished + Rough materials
 * on one page, with a single bar to send everything selected as one PO.
 * All state and handlers live in MaterialOrder and are passed in.
 */
export default function CombinedPOView({
  quote, materials, storeCatalog,
  finished, rough, combined, sentOnline,
}) {
  const { items: fItems, selectedIds: fSel, highlightedIds, overrides: fOver, onToggle: fToggle, onHighlight, onOverride: fOverride, sourceUpdates, selectedRealIds } = finished;
  const { items: rItems, selectedIds: rSel, highlightedIds: rHigh, overrides: rOver, onToggle: rToggle, onHighlight: rHighlight, onOverride: rOverride, polling, hasList, generating, onGenerate, onRefresh } = rough;

  const nFinished = fSel.size > 0 ? fSel.size : fItems.length;
  const nRough = rSel.size > 0 ? rSel.size : rItems.length;

  return (
    <div className="space-y-5">
      {/* One send bar for everything */}
      <Card className="p-4 border-primary/30 bg-primary/5 sticky top-2 z-10">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm font-semibold">Combined PO</p>
            <p className="text-xs text-muted-foreground">
              {nFinished} finished + {nRough} rough item{nFinished + nRough !== 1 ? 's' : ''} · {formatCurrency(combined.total)}
              {(fSel.size > 0 || rSel.size > 0) ? ' (selected)' : ' (all not yet sent)'}
            </p>
          </div>
          <Button onClick={combined.onSend} disabled={nFinished + nRough === 0} className="gap-2">
            <Send className="w-4 h-4" /> Send Combined PO
          </Button>
        </div>
      </Card>

      {/* 1 — HD Quotes */}
      <Card className="p-4">
        <SectionHeader icon={ClipboardList} title="HD Quotes" tone="bg-orange-100 text-orange-700" />
        <MaterialOrderEditTab quote={quote} materials={materials} storeCatalog={storeCatalog} />
      </Card>

      {/* 2 — Finished */}
      <Card className="p-4">
        <SectionHeader icon={Hammer} title="Finished Materials" count={fItems.length} tone="bg-blue-100 text-blue-700">
          <div className="flex items-center gap-3">
            {fSel.size > 0 && (
              <button
                className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                onClick={() => fItems.forEach(m => fSel.has(m.id) && fToggle(m.id))}
              >
                {fSel.size} selected · Clear
              </button>
            )}
            {fItems.length > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={fSel.size === fItems.length && fItems.length > 0}
                  onChange={(e) => {
                    fItems.forEach(m => {
                      const want = e.target.checked;
                      const has = fSel.has(m.id);
                      if (want && !has) fToggle(m.id);
                      if (!want && has) fToggle(m.id);
                    });
                  }}
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                Select All
              </label>
            )}
          </div>
        </SectionHeader>
        {fItems.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No unsent finished materials on this job.</p>
        ) : (
          <>
            <BulkSourceBar
              count={selectedRealIds.length}
              onSetSource={(s) => sourceUpdates.setSource(selectedRealIds, s)}
              onSetEta={(v) => sourceUpdates.requestEta(selectedRealIds, v)}
              onSetOrderDate={(v) => sourceUpdates.setOrderDate(selectedRealIds, v)}
              onSetOrderStatus={(v) => sourceUpdates.setOrderStatus(selectedRealIds, v)}
            />
            <div className="space-y-2">
              {fItems.map(m => (
                <SendMaterialRow
                  key={m.id}
                  material={m}
                  selected={fSel.has(m.id)}
                  highlighted={highlightedIds.has(m.id)}
                  overrides={fOver}
                  onToggle={() => fToggle(m.id)}
                  onToggleHighlight={() => onHighlight(m.id)}
                  onOverrideChange={(field, value) => fOverride(m.id, field, value)}
                  onSourceChange={(s) => sourceUpdates.setSource([m.id], s)}
                  onEtaChange={(v) => sourceUpdates.requestEta([m.id], v)}
                  onOrderDateChange={(v) => sourceUpdates.setOrderDate([m.id], v)}
                  onOnlineStatusChange={(v) => sourceUpdates.setOrderStatus([m.id], v)}
                />
              ))}
            </div>
          </>
        )}
      </Card>

      {/* 3 — Rough */}
      <Card className="p-4">
        <SectionHeader icon={Wrench} title="Rough Materials" count={rItems.length} tone="bg-amber-100 text-amber-700">
          {rSel.size > 0 && <p className="text-xs text-muted-foreground">{rSel.size} selected</p>}
        </SectionHeader>
        {rItems.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6">
            {polling || hasList ? (
              <>
                <Loader2 className="w-6 h-6 text-primary animate-spin" />
                <p className="text-sm text-muted-foreground">Generating rough materials list…</p>
                <Button variant="outline" size="sm" className="gap-2" onClick={onRefresh}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">No rough materials generated for this quote yet.</p>
                <Button onClick={onGenerate} disabled={generating} className="gap-2">
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {generating ? 'Generating…' : 'Generate Rough Materials'}
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {rItems.map(item => (
              <SendRoughMaterialRow
                key={item.id}
                item={item}
                selected={rSel.has(item.id)}
                highlighted={rHigh.has(item.id)}
                overrides={rOver}
                onToggle={() => rToggle(item.id)}
                onToggleHighlight={() => rHighlight(item.id)}
                onOverrideChange={(field, value) => rOverride(item.id, field, value)}
              />
            ))}
          </div>
        )}
      </Card>

      {sentOnline && <SentOnlineEtaCard materials={sentOnline.materials} onEtaChange={sentOnline.onEtaChange} />}
    </div>
  );
}