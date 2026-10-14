import React, { useState, useMemo } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import OverviewActivityRow from '@/components/scheduling/OverviewActivityRow';

/**
 * Renders overview items, nesting add-on / AFS items under their parent job's
 * row. Parent rows with children get a chevron (collapsed by default).
 * Items whose parent has no row in this list stay top-level so none are lost.
 */
export default function OverviewItemList({ items, schedulerLabelByQuoteId }) {
  const [expanded, setExpanded] = useState(() => new Set());

  const { topLevel, childrenByParent } = useMemo(() => {
    const parentIds = new Set(items.filter(i => !i.parentQuoteId).map(i => i.quoteId));
    const kids = {};
    const top = [];
    items.forEach(i => {
      if (i.parentQuoteId && parentIds.has(i.parentQuoteId)) {
        (kids[i.parentQuoteId] = kids[i.parentQuoteId] || []).push(i);
      } else {
        top.push(i);
      }
    });
    return { topLevel: top, childrenByParent: kids };
  }, [items]);

  const toggle = (quoteId) => setExpanded(prev => {
    const n = new Set(prev);
    n.has(quoteId) ? n.delete(quoteId) : n.add(quoteId);
    return n;
  });

  // The chevron sits on the first row of each parent; children render after
  // the parent's last row so grouping stays together.
  const lastIndexByQuote = {};
  topLevel.forEach((i, idx) => { lastIndexByQuote[i.quoteId] = idx; });
  const firstIndexByQuote = {};
  topLevel.forEach((i, idx) => { if (firstIndexByQuote[i.quoteId] === undefined) firstIndexByQuote[i.quoteId] = idx; });

  return topLevel.map((item, idx) => {
    const kids = childrenByParent[item.quoteId] || [];
    const hasKids = kids.length > 0 && firstIndexByQuote[item.quoteId] === idx;
    const isOpen = expanded.has(item.quoteId);
    const showKids = kids.length > 0 && isOpen && lastIndexByQuote[item.quoteId] === idx;
    return (
      <React.Fragment key={item.id}>
        <OverviewActivityRow
          item={item}
          schedulerLabelByQuoteId={schedulerLabelByQuoteId}
          chevron={hasKids ? { open: isOpen, count: kids.length, onToggle: () => toggle(item.quoteId) } : null}
        />
        {showKids && (
          <div className="ml-7 pl-2 border-l-2 border-muted">
            {kids.map(k => (
              <OverviewActivityRow key={k.id} item={k} schedulerLabelByQuoteId={schedulerLabelByQuoteId} />
            ))}
          </div>
        )}
      </React.Fragment>
    );
  });
}