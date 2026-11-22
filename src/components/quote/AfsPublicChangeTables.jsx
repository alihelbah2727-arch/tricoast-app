import React from 'react';
import { formatCurrency } from '@/lib/quoteUtils';
import { afsSortChangeRows, afsRowColor, splitAfsLineDescription, stripAfterSigning, afsServiceRowTitle } from '@/lib/afsChangeRows';

// Mirror of the AFS contract's section split: material changes are the
// ServiceLineItems the AFS configurator writes with the 'AFS Adjustment'
// category, everything else is a service line change.
const isMaterialAdjustment = (s) => s.category === 'AFS Adjustment' || s.service_type === 'AFS Adjustment';

const fmtAmount = (v) => {
  const n = Number(v || 0);
  return n < 0 ? `($${Math.abs(n).toFixed(2)})` : formatCurrency(n);
};

function ChangeRow({ line, showAmount, isServiceRow = false }) {
  const { mainDesc, matDesc, sku } = splitAfsLineDescription(line);
  // A custom line carries its wording in the description, so show it as the
  // title. A service row shows the description customized in the AFS
  // configurator in place of the original catalog line item name.
  const title = isServiceRow
    ? afsServiceRowTitle(line)
    : (line.is_custom ? (mainDesc || line.line_item_name) : line.line_item_name);
  const amount = Number(line.total_price != null ? line.total_price : (line.unit_price || 0));
  return (
    <tr style={{ color: afsRowColor(line) }}>
      <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'center', verticalAlign: 'top' }}>
        {line.quantity || 1}
      </td>
      <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', verticalAlign: 'top', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
        <div style={{ fontWeight: '600' }}>{stripAfterSigning(title)}</div>
        {!isServiceRow && (sku || matDesc) && (
          <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: '400', marginTop: '2px', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
            {sku ? `SKU: ${sku}` : ''}{sku && matDesc ? ' · ' : ''}{matDesc ? `Desc: ${matDesc}` : ''}
          </div>
        )}
      </td>
      {showAmount && (
        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right', verticalAlign: 'top', fontWeight: '600', whiteSpace: 'nowrap' }}>
          {fmtAmount(amount)}
        </td>
      )}
    </tr>
  );
}

function ChangeSection({ label, items, showAmount, isServiceSection = false }) {
  return (
    <div style={{ marginBottom: '16px' }}>
      <div style={{ background: '#4a5568', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', letterSpacing: '0.3px' }}>
        {label}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', tableLayout: 'fixed', border: '1px solid #e5e7eb', borderTop: 'none' }}>
        <colgroup>
          <col style={{ width: '64px' }} />
          <col />
          {showAmount && <col style={{ width: '120px' }} />}
        </colgroup>
        <tbody>
          {items.map((line, i) => <ChangeRow key={line.id || i} line={line} showAmount={showAmount} isServiceRow={isServiceSection} />)}
        </tbody>
      </table>
    </div>
  );
}

/**
 * AFS add-on change tables for the public quote link: the same material /
 * service line split and removed-red / added-green presentation as the AFS
 * contract. Service line pricing is hidden when the quote was configured to be
 * sent without it (afs_pricing_visible === false), exactly like the contract.
 */
export default function AfsPublicChangeTables({ services = [], pricingVisible = true }) {
  const rows = (services || []).filter((s) => s.line_item_name && !s.is_optional);
  const materialItems = afsSortChangeRows(rows.filter(isMaterialAdjustment));
  const serviceItems = afsSortChangeRows(rows.filter((s) => !isMaterialAdjustment(s)));

  if (materialItems.length === 0 && serviceItems.length === 0) return null;

  return (
    <div style={{ marginBottom: '24px' }}>
      {materialItems.length > 0 && (
        <ChangeSection label="MATERIAL CHANGES / ADD-ONS" items={materialItems} showAmount />
      )}
      {serviceItems.length > 0 && (
        <ChangeSection label="SERVICE LINE CHANGES / ADD-ONS" items={serviceItems} showAmount={pricingVisible !== false} isServiceSection />
      )}
    </div>
  );
}