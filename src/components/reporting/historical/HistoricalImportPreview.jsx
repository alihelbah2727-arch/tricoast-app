import React from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';

const FIELD_LABELS = {
  lead_number: 'Lead number',
  customer_name: 'Customer',
  email: 'Email',
  phone: 'Phone',
  address: 'Address',
  city: 'City',
  postal_code: 'Postal code',
  region: 'Region',
  district: 'District',
  store_number: 'Store #',
  store_name: 'Store name',
  lead_type: 'Lead type',
  renovation_type: 'Renovation type',
  project_type: 'Project type',
  source: 'Source',
  assigned_to_name: 'Assigned rep',
  assigned_to_email: 'Rep email',
  status: 'Status',
  closing_reason_category: 'Closing reason',
  closing_reason_notes: 'Closing notes',
  revenue: 'Revenue',
  date_lead_captured: 'Lead date',
  site_visit_date: 'Site visit date',
};

function Tile({ value, label, className = '' }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className={`text-lg font-bold leading-none ${className}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-1">{label}</p>
    </div>
  );
}

export default function HistoricalImportPreview({ preview }) {
  const {
    headers = [], mapping = {}, unmapped = [], extraColumns = [], rows = [], invalid = [], duplicates = [],
    dateFrom, dateTo, revenueTotal = 0,
  } = preview;
  const mapped = Object.entries(mapping);
  const hasRevenue = mapping.revenue !== undefined;
  const retained = extraColumns.length ? extraColumns : unmapped;
  const totalColumns = headers.filter(Boolean).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Tile value={rows.length.toLocaleString()} label="Rows ready" />
        <Tile value={invalid.length.toLocaleString()} label="Rows skipped" className="text-amber-600" />
        <Tile value={duplicates.length.toLocaleString()} label="Duplicate lead numbers" className="text-amber-600" />
        <Tile
          value={dateFrom ? `${dateFrom} → ${dateTo}` : '—'}
          label="Date range in file"
          className="text-sm"
        />
        {hasRevenue ? (
          <Tile
            value={`$${Math.round(revenueTotal).toLocaleString()}`}
            label="Revenue in file"
            className="text-sm"
          />
        ) : null}
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1.5">
          Columns recognised — {mapped.length} of {totalColumns}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {mapped.map(([field, index]) => (
            <Badge key={field} variant="outline" className="font-normal">
              {FIELD_LABELS[field] || field}
              <span className="text-muted-foreground ml-1">← {headers[index]}</span>
            </Badge>
          ))}
        </div>
        {retained.length ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {retained.length} other column{retained.length === 1 ? '' : 's'} kept with every row:
            </span>{' '}
            {retained.join(', ')}
          </p>
        ) : null}
        {!mapping.date_lead_captured ? (
          <p className="mt-1.5 flex items-center gap-1 text-xs text-amber-700">
            <AlertTriangle className="w-3.5 h-3.5" />
            No date column found — these rows will only appear when the report has no date range.
          </p>
        ) : null}
      </div>

      {rows.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr className="text-left text-muted-foreground">
                <th className="py-1.5 px-2 font-medium">Lead #</th>
                <th className="py-1.5 px-2 font-medium">Customer</th>
                <th className="py-1.5 px-2 font-medium">Date</th>
                <th className="py-1.5 px-2 font-medium">Status</th>
                <th className="py-1.5 px-2 font-medium">Source</th>
                <th className="py-1.5 px-2 font-medium">Rep</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 6).map((row) => (
                <tr key={`${row.row_number}-${row.lead_number_key}`} className="border-t">
                  <td className="py-1.5 px-2 tabular-nums">{row.lead_number || '—'}</td>
                  <td className="py-1.5 px-2">{row.customer_name || '—'}</td>
                  <td className="py-1.5 px-2 tabular-nums">{row.lead_date || '—'}</td>
                  <td className="py-1.5 px-2">{row.status || '—'}</td>
                  <td className="py-1.5 px-2">{row.source || '—'}</td>
                  <td className="py-1.5 px-2">{formatPersonName(row.assigned_to_name) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {invalid.length ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
          <p className="text-xs font-medium text-amber-900">
            {invalid.length} row(s) will be skipped
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            {invalid.slice(0, 5).map((r) => `Row ${r.rowNumber}: ${r.reason}`).join(' · ')}
            {invalid.length > 5 ? ' …' : ''}
          </p>
        </div>
      ) : null}
    </div>
  );
}