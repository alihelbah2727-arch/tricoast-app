import { format } from 'date-fns';

// Generates a landscape PDF table of the currently-filtered leads.
// jsPDF is lazy-loaded on click so the heavy lib stays out of the page's main
// chunk (and can't break dynamic page imports on load).
export async function exportLeadsToPdf(leads = [], { filterLabel = '' } = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const tableWidth = pageWidth - margin * 2;
  let y = margin;

  // Title block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Leads Report', margin, y + 12);
  y += 26;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${format(new Date(), 'MMM d, yyyy h:mm a')}  ·  ${leads.length} leads${filterLabel ? `  ·  ${filterLabel}` : ''}`, margin, y);
  y += 16;

  const cols = [
    { header: 'Lead #', key: 'lead_number', w: 50 },
    { header: 'Booking ID', key: 'booking_id', w: 60 },
    { header: 'Customer', key: 'customer_name', w: 105 },
    { header: 'Email', key: 'email', w: 130 },
    { header: 'Phone', key: 'phone', w: 75 },
    { header: 'Status', key: 'status', w: 58 },
    { header: 'Renovation', key: 'renovation_type', w: 80 },
    { header: 'Region', key: 'region', w: 70 },
    { header: 'Rep', key: 'assigned_to_name', w: 80 },
    { header: 'Captured', key: 'date_lead_captured', w: 60 },
  ];

  const headerHeight = 18;
  const rowHeight = 15;
  const lightRow = [248, 250, 252];

  const drawHeader = (topY) => {
    doc.setFillColor(242, 101, 34); // primary orange
    doc.rect(margin, topY, tableWidth, headerHeight, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    let x = margin + 4;
    cols.forEach(c => {
      doc.text(c.header, x, topY + 12);
      x += c.w;
    });
    return topY + headerHeight;
  };

  y = drawHeader(y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(7);

  leads.forEach((lead, i) => {
    if (y + rowHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
      y = drawHeader(y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(7);
    }
    if (i % 2 === 1) {
      doc.setFillColor(...lightRow);
      doc.rect(margin, y, tableWidth, rowHeight, 'F');
    }
    let x = margin + 4;
    cols.forEach(c => {
      let val = lead[c.key] || '';
      if (c.key === 'date_lead_captured' && val) {
        const d = new Date(val);
        if (!isNaN(d.getTime())) val = format(d, 'MMM d, yyyy');
      }
      const max = Math.max(4, Math.floor((c.w - 6) / 3.4));
      if (String(val).length > max) val = String(val).slice(0, max - 1) + '…';
      doc.text(String(val), x, y + 10);
      x += c.w;
    });
    y += rowHeight;
  });

  doc.save(`leads-report-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
}