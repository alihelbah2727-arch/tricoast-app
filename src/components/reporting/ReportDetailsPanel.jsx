import React from 'react';

/**
 * The inline detail drawer used by the Reporting overview. It sits directly
 * under the overview block that was clicked and shows that block's own existing
 * report content, so the detail can be inspected without leaving the overview.
 */
export default function ReportDetailsPanel({ title, onClose, onOpenFull, openLabel = 'Open full report', children }) {
  return (
    <div style={{ border: '1px solid #14181d', background: '#fbf8f0', padding: '16px 18px', marginTop: 12 }}>
      <div
        className="lgx-sh"
        style={{ borderTop: '4px solid #14181d', paddingTop: 12, marginBottom: 14 }}
      >
        <h2>{title} — details</h2>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexShrink: 0 }}>
          {onOpenFull && (
            <button type="button" className="lgx-link" onClick={onOpenFull}>{openLabel} →</button>
          )}
          <button type="button" className="lgx-link" onClick={onClose}>Close</button>
        </div>
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}