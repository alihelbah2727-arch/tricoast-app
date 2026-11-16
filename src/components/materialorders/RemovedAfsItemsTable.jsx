import React from 'react';

/**
 * Lines an AFS removed from the sold contract. They are shown at the end of the
 * final PO list, struck through and flagged "do not order", so the table matches
 * the final item list in the summary instead of silently dropping them.
 */

const CHIP = {
  color: '#991B1B',
  background: '#FEE2E2',
  border: '1px solid #FCA5A5',
  fontSize: '9px',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  lineHeight: 1,
  padding: '2px 6px',
  borderRadius: '999px',
  whiteSpace: 'nowrap',
};

export default function RemovedAfsItemsTable({ rows = [] }) {
  if (!rows.length) return null;

  return (
    <div className="mb-4">
      <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#991B1B', marginTop: '24px', marginBottom: '12px' }}>
        Excluded by AFS — do not order ({rows.length})
      </h3>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ background: '#991B1B', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
            <th style={{ background: '#991B1B', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
            <th style={{ background: '#991B1B', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
            <th style={{ background: '#991B1B', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Reason</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ background: '#FEF2F2', borderLeft: '4px solid #DC2626' }}>
              <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ textDecoration: 'line-through', color: '#7F1D1D', fontWeight: 500 }}>{r.material || '—'}</span>
                  <span style={CHIP}>Removed by AFS</span>
                </div>
                {r.addonNumber && (
                  <div style={{ fontSize: '10px', color: '#991B1B', marginTop: '2px' }}>{r.addonNumber}</div>
                )}
              </td>
              <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#7F1D1D' }}>{r.sku || '—'}</td>
              <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee', color: '#991B1B', textDecoration: 'line-through' }}>{r.qty || '—'}</td>
              <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#991B1B' }}>Removed after signing</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}