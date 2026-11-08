import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';

const PREVIEW_ROWS = 12;

/**
 * The records a Reporting KPI is made of, opened inline under the summary
 * blocks. Quote rows link straight to the job so a figure can be verified and
 * followed up without leaving the overview; the list uses the same filters as
 * the KPI.
 */
export default function KpiRecordDrilldown({ title, total, rows = [], kind = 'quote', onClose, onOpenFull }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, PREVIEW_ROWS);
  const complete = rows.length === total;
  const amountTotal = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const noun = kind === 'lead' ? 'lead' : 'job';

  return (
    <div style={{ border: '1px solid #14181d', background: '#fbf8f0', padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 10 }}>
        <div>
          <h4 style={{ margin: '0 0 4px', font: '800 14px "Arial Narrow", Arial, sans-serif', textTransform: 'uppercase', letterSpacing: '.16em' }}>
            {title}
          </h4>
          <p style={{ margin: 0, font: 'italic 14px Georgia, serif', color: '#5a5348' }}>
            {complete
              ? `${total} matching ${noun}${total === 1 ? '' : 's'}`
              : `Showing the latest ${rows.length} of ${total} matching ${noun}s`}
            {kind === 'quote' && complete && total > 0 && ` · ${formatCurrency(amountTotal)} in total`}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexShrink: 0 }}>
          {onOpenFull && (
            <button type="button" className="lgx-link" onClick={onOpenFull}>Full report →</button>
          )}
          <button type="button" className="lgx-link" onClick={onClose}>Close</button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p style={{ font: 'italic 15px Georgia, serif', color: '#5a5348', textAlign: 'center', padding: '18px 0', margin: 0 }}>
          No matching records for these filters.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th>{kind === 'lead' ? 'Lead' : 'Job'}</th>
                  <th>Status</th>
                  <th>{kind === 'lead' ? 'Created' : 'Date'}</th>
                  <th>{kind === 'lead' ? 'Region / Type' : 'Consultant / Region'}</th>
                  <th className="text-right">{kind === 'lead' ? 'Phone' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {kind === 'quote' ? (
                        <Link to={`/quote/${row.id}`} style={{ display: 'block', color: '#14181d' }}>
                          <span style={{ fontWeight: 700 }}>{row.quote_number || '—'}</span>
                          <span style={{ display: 'block', font: 'italic 13px Georgia, serif', color: '#5a5348', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{row.customer_name}</span>
                        </Link>
                      ) : (
                        <>
                          <span style={{ fontWeight: 700 }}>{row.lead_number || '—'}</span>
                          <span style={{ display: 'block', font: 'italic 13px Georgia, serif', color: '#5a5348', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{row.customer_name}</span>
                        </>
                      )}
                    </td>
                    <td>{row.status || '—'}</td>
                    <td style={{ color: '#5a5348' }}>{row.date || '—'}</td>
                    <td>
                      <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                        {kind === 'lead' ? row.region || '—' : row.sales_rep_name || '—'}
                      </span>
                      <span style={{ display: 'block', font: 'italic 13px Georgia, serif', color: '#5a5348' }}>
                        {kind === 'lead' ? row.lead_type || '' : row.region || ''}
                      </span>
                    </td>
                    <td className="text-right">
                      {kind === 'lead' ? row.phone || '—' : formatCurrency(row.amount || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > PREVIEW_ROWS && (
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
              <button type="button" className="lgx-b" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show less' : `Show all ${rows.length} records`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}