import React from 'react';

/**
 * One area block on the Reporting overview: a titled list of label/value rows
 * plus a single action that jumps to the detailed report for that area.
 * Clicking the block itself expands that area's report details inline.
 */
export default function OverviewSection({ title, rows, action, onAction, expanded, onToggle }) {
  return (
    <div
      role={onToggle ? 'button' : undefined}
      tabIndex={onToggle ? 0 : undefined}
      onClick={onToggle}
      onKeyDown={onToggle ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      } : undefined}
      className="lgx-col"
      style={{
        cursor: onToggle ? 'pointer' : undefined,
        background: expanded ? '#efe8d9' : undefined,
        transition: 'background 0.2s',
      }}
    >
      <h3>{title}</h3>
      <div>
        {rows.map((row) => (
          <div key={row.label} className="lgx-row">
            <span>{row.label}</span>
            <b>{row.value}</b>
          </div>
        ))}
      </div>
      {action && (
        <button
          type="button"
          className="lgx-link"
          style={{ marginTop: 10 }}
          onClick={(e) => {
            e.stopPropagation();
            onAction?.();
          }}
        >
          {action} →
        </button>
      )}
    </div>
  );
}