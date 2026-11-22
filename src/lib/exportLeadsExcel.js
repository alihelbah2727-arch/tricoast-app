import { format } from 'date-fns';
import { exportToExcel } from '@/lib/exportExcel';

// Exports the currently-filtered leads to a multi-column .xlsx file.
// Mirrors the columns used by the leads-list PDF export.
export function exportLeadsToExcel(leads = [], { filterLabel = '' } = {}) {
  const headers = [
    'Lead #', 'Booking ID', 'Customer', 'Email', 'Phone',
    'Status', 'Renovation', 'Region', 'Store #', 'Store Name', 'Rep', 'Captured',
    'Closing Reason (No Opp)', 'Closing Notes',
  ];
  const rows = leads.map((lead) => {
    let captured = lead.date_lead_captured || '';
    if (captured) {
      const d = new Date(captured);
      if (!isNaN(d.getTime())) captured = format(d, 'MMM d, yyyy');
    }
    return [
      lead.lead_number || '',
      lead.booking_id || '',
      lead.customer_name || '',
      lead.email || '',
      lead.phone || '',
      lead.status || '',
      lead.renovation_type || '',
      lead.region || '',
      lead.store_number || '',
      lead.store_name || '',
      lead.assigned_to_name || '',
      captured,
      lead.closing_reason_category || '',
      lead.closing_reason_notes || '',
    ];
  });

  const subtitle = `${leads.length} leads${filterLabel ? ` · ${filterLabel}` : ''}`;
  const filename = `leads-report-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;

  exportToExcel(filename, [
    {
      name: 'Leads',
      headers,
      rows,
    },
    {
      // Tiny metadata sheet so the filter context travels with the file.
      name: 'Report Info',
      headers: ['Generated', 'Filter'],
      rows: [[format(new Date(), 'MMM d, yyyy h:mm a'), subtitle]],
    },
  ]);
}