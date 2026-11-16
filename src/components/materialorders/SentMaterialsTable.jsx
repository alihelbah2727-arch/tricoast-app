import React from 'react';
import MaterialOriginTag from './MaterialOriginTag';
import AfsInlineChangeDetail, { AfsChangeToggle } from './AfsInlineChangeDetail';
import { summarizeAfsChanges } from '@/lib/afsInlineChanges';
import { formatCurrency } from '@/lib/quoteUtils';

const TH = { background: '#1B2A4A', color: 'white', padding: '8px 12px', fontSize: '11px' };

/**
 * Materials already sent to a vendor, shown at the top of the final PO list.
 * AFS-changed lines keep their origin badge and inline before/after summary.
 */
export default function SentMaterialsTable({ materials = [], afsChangeMap, expandedIds, onToggle, canUndo, onUndo }) {
  if (!materials.length) return null;

  return (
    <>
      <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A', marginTop: '24px', marginBottom: '12px' }}>
        Already Sent ({materials.length})
      </h3>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px', opacity: 0.7 }}>
        <thead>
          <tr>
            <th style={{ ...TH, textAlign: 'left' }}>Material</th>
            <th style={{ ...TH, textAlign: 'left' }}>SKU</th>
            <th style={{ ...TH, textAlign: 'left' }}>Store</th>
            <th style={{ ...TH, textAlign: 'left' }}>Description</th>
            <th style={{ ...TH, textAlign: 'center' }}>Qty / Unit</th>
            <th style={{ ...TH, textAlign: 'right' }}>Unit Price</th>
            <th style={{ ...TH, textAlign: 'left' }}>Sent To</th>
            {canUndo && <th className="no-print" style={TH}></th>}
          </tr>
        </thead>
        <tbody>
          {materials.map((m, i) => {
            const afsChange = afsChangeMap?.get(m.id);
            return (
              <React.Fragment key={m.id || i}>
                <tr style={{ background: afsChange ? '#FFF8ED' : (i % 2 === 0 ? '#f0f0f0' : '#e8e8e8'), borderLeft: afsChange ? '4px solid #F26522' : 'none' }}>
                  <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{m.material}</span>
                      <MaterialOriginTag
                        afs={!!afsChange || !!m._afs}
                        label={m._afs ? (m._afsType === 'added' ? 'Added by AFS' : 'Changed by AFS') : undefined}
                      />
                      {afsChange && (
                        <AfsChangeToggle
                          count={afsChange.changes.length}
                          open={expandedIds?.has(m.id)}
                          onToggle={() => onToggle(m.id)}
                        />
                      )}
                    </div>
                    {afsChange && (
                      <div style={{ fontSize: '10px', color: '#B4460F', marginTop: '2px', lineHeight: 1.35 }}>
                        {summarizeAfsChanges(afsChange.changes)}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                  <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>
                    {m.quantity}<span style={{ fontSize: '10px', color: '#888', marginLeft: '2px' }}>{m.qty_unit || 'Each'}</span>
                  </td>
                  <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(m.unit_price)}</td>
                  <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#666' }}>{m.po_sent_to || '—'}</td>
                  {canUndo && (
                    <td className="no-print" style={{ padding: '4px 8px', borderBottom: '1px solid #eee' }}>
                      <button
                        onClick={() => onUndo(m.id)}
                        style={{ fontSize: '11px', color: '#dc2626', background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '4px', padding: '2px 8px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                        title="Mark as not sent"
                      >
                        Undo Sent
                      </button>
                    </td>
                  )}
                </tr>
                {afsChange && expandedIds?.has(m.id) && <AfsInlineChangeDetail colSpan={canUndo ? 8 : 7} change={afsChange} />}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}