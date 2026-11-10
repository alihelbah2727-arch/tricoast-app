import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { GitBranch } from 'lucide-react';
import MaterialAfsSidePanel from '@/components/quote/MaterialAfsSidePanel';

/**
 * Rendered on an AFS add-on quote (a child quote with parent_quote_id and
 * renovation_type === 'AFS Add-on'). Lets the user update the AFS configuration
 * directly from the add-on quote, instead of navigating back to the original
 * parent quote. Reuses MaterialAfsSidePanel, pointed at the parent quote so the
 * configurator loads the parent's material lines as the baseline and treats the
 * current add-on as the existing AFS to update.
 */
export default function AfsUpdateFromAddon({ addOnQuote }) {
  const parentId = addOnQuote?.parent_quote_id;
  const [searchParams] = useSearchParams();
  const [open, setOpen] = useState(searchParams.get('afs') === '1');
  const queryClient = useQueryClient();

  const { data: parentQuote } = useQuery({
    queryKey: ['quote', parentId],
    queryFn: () => base44.entities.Quote.get(parentId),
    enabled: !!parentId,
  });

  const { data: parentMaterials = [] } = useQuery({
    queryKey: ['materialLines', parentId],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: parentId }),
    enabled: !!parentId,
  });

  // Exclude AFS Archive snapshots — they are record-keeping for the AFS add-on,
  // not real material lines on the parent.
  const sourceMaterialItems = (parentMaterials || []).filter(
    (m) => m.source !== 'AFS Archive'
  );

  const handleSaved = () => {
    setOpen(false);
    // Refresh the current add-on quote's own data so the Quote Builder reflects
    // the updated AFS totals / archived lines without a full reload.
    if (addOnQuote?.id) {
      queryClient.invalidateQueries({ queryKey: ['quote', addOnQuote.id] });
      queryClient.invalidateQueries({ queryKey: ['materialLines', addOnQuote.id] });
      queryClient.invalidateQueries({ queryKey: ['serviceLines', addOnQuote.id] });
    }
    queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', parentId] });
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="gap-2"
        title="Update this AFS add-on's price/credit adjustments"
      >
        <GitBranch className="w-4 h-4" /> Update AFS
      </Button>
      <MaterialAfsSidePanel
        open={open}
        onClose={handleSaved}
        onSaved={handleSaved}
        quoteId={parentId}
        parentQuote={parentQuote}
        sourceMaterialItems={sourceMaterialItems}
        addonId={addOnQuote?.id}
      />
    </>
  );
}