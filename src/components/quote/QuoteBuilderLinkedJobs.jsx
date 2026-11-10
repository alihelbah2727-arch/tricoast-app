import React from 'react';

/**
 * Compact "Merged from" and "Add-On Contracts" chips shown above the builder
 * sections. Read-only.
 */
export default function QuoteBuilderLinkedJobs({ sourceQuotes = [], childAddOnQuotes = [], label }) {
  const merged = sourceQuotes.filter(Boolean);
  const addOns = childAddOnQuotes.filter(c => !c.is_deleted);
  if (merged.length === 0 && addOns.length === 0) return null;

  return (
    <>
      {merged.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label('Merged from:')}</span>
          {(() => {
            const typeCounts = merged.reduce((acc, sq) => { acc[sq.renovation_type] = (acc[sq.renovation_type] || 0) + 1; return acc; }, {});
            const typeIndexes = {};
            return merged.map((sq) => {
              const isDuplicate = typeCounts[sq.renovation_type] > 1;
              typeIndexes[sq.renovation_type] = (typeIndexes[sq.renovation_type] || 0) + 1;
              const typeLabel = sq.renovation_type
                ? isDuplicate ? `${sq.renovation_type} #${typeIndexes[sq.renovation_type]}` : sq.renovation_type
                : null;
              return (
                <span key={sq.id} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-full px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  <span className="font-mono text-primary">{sq.quote_number}</span>
                  {typeLabel && <span className="text-slate-400">·</span>}
                  {typeLabel && <span>{typeLabel}</span>}
                </span>
              );
            });
          })()}
        </div>
      )}

      {addOns.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-blue-600 uppercase tracking-wide">{label('Add-On Contracts:')}</span>
          {addOns.map(child => (
            <span
              key={child.id}
              className="inline-flex items-center gap-1.5 bg-white border border-blue-200 rounded-full px-2 py-0.5 text-[11px] font-medium text-blue-700"
            >
              <span className="font-mono text-primary">{child.quote_number}</span>
              {child.renovation_type && <><span className="text-blue-400">·</span><span>{child.renovation_type}</span></>}
              {child.status && <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] ${child.status === 'Sold' || child.status === 'Sold Paid in Full' ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>{child.status}</span>}
            </span>
          ))}
        </div>
      )}
    </>
  );
}