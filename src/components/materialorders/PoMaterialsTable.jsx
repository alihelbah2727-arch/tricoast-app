import React from 'react';
import MaterialOriginTag from './MaterialOriginTag';
import AfsInlineChangeDetail, { AfsChangeToggle } from './AfsInlineChangeDetail';
import { summarizeAfsChanges } from '@/lib/afsInlineChanges';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * One compact table for the whole finished-materials PO: materials already sent
 * to the vendor first (dimmed), then everything still to send. A single header
 * and one total replace the two separate tables, so the panel stays short.
 */

const cell = { padding: '5px 10px', fontSize: '11px', borderBottom: '1px solid #eee', verticalAlign: 'top' };
const head = { background: '#1B2A4A', color: 'white', padding: '6px 10px', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.4px' };

function SectionRow({ label, note, dark }) {
  return (
    <tr>
      <td
        colSpan={7}
        style={{
          padding: '4px 10px',
          fontSize: '10px',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          background: dark ? '#eef2f7' : '#f4f4f5',
          color: dark ? '#1B2A4A' : '#6b7280',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        {label}
        {note && <span style={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0, marginLeft: '6px', color: '#9ca3af' }}>{note}</span>}
      </td>
    </tr>
  );
}

export default function PoMaterialsTable({
  toSend = [],
  alreadySent = [],
  afsChangeMap,
  expandedIds,
  onToggle,
  highlightedIds,
  canUndo,
  onUndo,
}) {
  if (!toSend.length && !alreadySent.length) {
    return <p className="text-center text-muted-foreground py-8 text-sm">No materials on this quote</p>;
  }

  const totalToSend = toSend.reduce((s, m) => s + (Number(m.unit_price) || 0) * (Number(m.quantity) || 1), 0);

  const renderRow = (m, i, sent) => {
    const afsChange = afsChangeMap?.get(m.id);
    const highlighted = !sent && highlightedIds?.has(m.id);
    const rowBg = sent
      ? '#f7f7f8'
      : afsChange ? '#FFF8ED' : highlighted ? '#fef08a' : i % 2 === 0 ? 'white' : '#fafafa';

    return (
      <React.Fragment key={m.id || i}>
        <tr
          style={{
            background: rowBg,
            borderLeft: afsChange ? '3px solid #F26522' : highlighted ? '3px solid #eab308' : 'none',
            opacity: sent ? 0.75 : 1,
          }}
        >
          <td style={{ ...cell, fontWeight: 500, maxWidth: '320px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
              <span style={{ textDecoration: sent ? 'line-through' : 'none' }}>{m.material}</span>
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
            </span>
            {afsChange && (
              <div style={{ fontSize: '10px', color: '#B4460F', marginTop: '1px', lineHeight: 1.3 }}>
                <span style={{ fontWeight: 700 }}>Final:&nbsp;</span>
                {summarizeAfsChanges(afsChange.changes)}
              </div>
            )}
          </td>
          <td style={{ ...cell, fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
          <td style={{ ...cell, color: '#555' }}>{m.store || '—'}</td>
          <td style={{ ...cell, color: '#666', fontSize: '10.5px', lineHeight: 1.3 }}>{m.description || '—'}</td>
          <td style={{ ...cell, textAlign: 'center' }}>
            {m.quantity}
            <span style={{ fontSize: '9px', color: '#888', marginLeft: '2px' }}>{m.qty_unit || 'Each'}</span>
          </td>
          <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{formatCurrency(m.unit_price)}</td>
          <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap', fontSize: '10px', color: '#6b7280' }}>
            {sent ? (
              <span className="inline-flex items-center gap-2">
                <span>{m.po_sent_to || 'sent'}</span>
                {canUndo && (
                  <button
                    onClick={() => onUndo(m.id)}
                    className="no-print text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-100"
                    title="Mark as not sent"
                  >
                    Undo
                  </button>
                )}
              </span>
            ) : (
              ''
            )}
          </td>
        </tr>
        {afsChange && expandedIds?.has(m.id) && <AfsInlineChangeDetail colSpan={7} change={afsChange} />}
      </React.Fragment>
    );
  };

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ ...head, textAlign: 'left' }}>Material</th>
          <th style={{ ...head, textAlign: 'left' }}>SKU</th>
          <th style={{ ...head, textAlign: 'left' }}>Store</th>
          <th style={{ ...head, textAlign: 'left' }}>Description</th>
          <th style={{ ...head, textAlign: 'center' }}>Qty</th>
          <th style={{ ...head, textAlign: 'right' }}>Unit</th>
          <th style={{ ...head, textAlign: 'right' }}>{alreadySent.length ? 'Sent to' : ''}</th>
        </tr>
      </thead>
      <tbody>
        {alreadySent.length > 0 && (
          <>
            <SectionRow label={`Already sent (${alreadySent.length})`} note="excluded from this order" />
            {alreadySent.map((m, i) => renderRow(m, i, true))}
          </>
        )}
        {toSend.length > 0 && (
          <>
            {alreadySent.length > 0 && <SectionRow label={`To send (${toSend.length})`} dark />}
            {toSend.map((m, i) => renderRow(m, i, false))}
          </>
        )}
      </tbody>
      {toSend.length > 0 && (
        <tfoot>
          <tr>
            <td colSpan={5} style={{ padding: '7px 10px', fontWeight: 700, background: '#1B2A4A', color: 'white', fontSize: '11px' }}>
              Total to send ({toSend.length})
            </td>
            <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700, background: '#1B2A4A', color: 'white', fontSize: '11px' }}>
              {formatCurrency(totalToSend)}
            </td>
            <td style={{ background: '#1B2A4A' }} />
          </tr>
        </tfoot>
      )}
    </table>
  );
}