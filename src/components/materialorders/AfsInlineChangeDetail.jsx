import React from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Per-row trigger shown on a PO material that has AFS changes attached.
 * The row itself is highlighted; this button expands the before/after detail.
 */
export function AfsChangeToggle({ count, open, onToggle }) {
  if (!count) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="no-print"
      aria-expanded={open}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 7px',
        fontSize: '10px',
        fontWeight: '700',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: '#B4460F',
        background: '#FFF1E4',
        border: '1px solid #F9C7A4',
        borderRadius: '999px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
      title={open ? 'Hide AFS changes' : 'Show AFS changes'}
    >
      AFS · {count} {count === 1 ? 'change' : 'changes'}
      <ChevronDown
        className="w-3 h-3"
        style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms ease' }}
      />
    </button>
  );
}

/**
 * Expanded comparison row rendered directly under the material it belongs to.
 */
export default function AfsInlineChangeDetail({ colSpan = 6, change }) {
  if (!change) return null;
  return (
    <tr>
      <td colSpan={colSpan} style={{ padding: '0 12px 10px', background: '#FFF8ED', borderBottom: '1px solid #F7E0C6' }}>
        <div style={{ background: 'white', border: '1px solid #F7E0C6', borderLeft: '3px solid #F26522', borderRadius: '6px', padding: '10px 12px' }}>
          <p style={{ fontSize: '10px', fontWeight: '700', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#F26522', margin: '0 0 8px' }}>
            {change.label}
          </p>
          <div style={{ display: 'grid', gap: '5px' }}>
            {change.changes.map((c) => (
              <div key={`${c.key}-${c.to}`} style={{ display: 'flex', alignItems: 'baseline', gap: '8px', fontSize: '11px', flexWrap: 'wrap' }}>
                <span style={{ minWidth: '82px', color: '#6b7280', fontWeight: '600' }}>{c.label}</span>
                <span style={{ color: '#9ca3af', textDecoration: 'line-through' }}>{c.from}</span>
                <span style={{ color: '#F26522', fontWeight: '700' }}>&rarr;</span>
                <span style={{ color: '#1B2A4A', fontWeight: '700' }}>{c.to}</span>
              </div>
            ))}
          </div>
        </div>
      </td>
    </tr>
  );
}