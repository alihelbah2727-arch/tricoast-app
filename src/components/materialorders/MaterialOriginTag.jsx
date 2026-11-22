import React from 'react';

/**
 * Marks where a material line on a purchase order came from: "Original" for a
 * line that was on the signed contract, "AFS" for one an add-on changed or
 * added after signing. Keeps the two states separable anywhere a list mixes
 * them (PO tables, send rows, combined PO).
 *
 * Pass `label` to spell the change out ("Added by AFS", "Changed by AFS") when
 * the row itself should tell purchasing what happened without a click.
 */
export default function MaterialOriginTag({ afs = false, label, className = '' }) {
  const tone = afs
    ? { color: '#9A3412', background: '#FFEDD5', border: '1px solid #FDBA74' }
    : { color: '#475569', background: '#F1F5F9', border: '1px solid #CBD5E1' };

  return (
    <span
      className={className}
      title={afs ? 'Changed or added by an AFS change order' : 'Original material on the signed contract'}
      style={{
        ...tone,
        fontSize: '9px',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        lineHeight: 1,
        padding: '2px 6px',
        borderRadius: '999px',
        whiteSpace: 'nowrap',
      }}
    >
      {label || (afs ? 'AFS' : 'Original')}
    </span>
  );
}