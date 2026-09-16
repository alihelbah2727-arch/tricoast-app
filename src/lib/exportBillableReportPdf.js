// Branded PDF export for the consultant Billable Commissions report.
// Uses jsPDF directly (lazy-loaded) to draw a TriCoast-branded letterhead,
// consultant block, and a styled line-item table with a total row.
import { format } from 'date-fns';

const TRICOAST_LOGO_URL =
  'https://static.wixstatic.com/media/46ea91_10e569c1e9634be4a5d6ed39ca7d6266~mv2.png';

const BRAND = {
  primary: [18, 90, 54],      // TriCoast orange hsl(18 90% 54%)
  dark: [220, 50, 18],        // sidebar navy
  muted: [110, 116, 130],
  border: [220, 200, 190],
  rowAlt: [250, 246, 244],
  headerBg: [220, 50, 18],
  headerText: [255, 255, 255],
  totalBg: [252, 233, 221],
};

function money(v) {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
  }).format(v || 0);
}

function fmtDate(d) {
  if (!d) return '';
  try { return format(new Date(d), 'MMM d, yyyy'); } catch { return ''; }
}

function fmtDateShort(d) {
  if (!d) return '';
  try { return format(new Date(d), 'MMM d'); } catch { return ''; }
}

// Load the logo into the PDF as PNG data. Fetch as blob → base64.
async function fetchLogoData(jsPDF) {
  try {
    const res = await fetch(TRICOAST_LOGO_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Export a branded Billable Commissions report as a PDF.
 * @param {Object} opts
 * @param {Array} opts.items   billable items (from CommissionTracker.buildItem)
 * @param {Object} opts.user   the authenticated user (full_name, email, gst_number)
 */
export async function exportBillableReportPdf({ items, user }) {
  if (!items || items.length === 0) return;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 40;

  // --- Letterhead / branding ---
  const logoData = await fetchLogoData(jsPDF);
  if (logoData) {
    try {
      pdf.addImage(logoData, 'PNG', margin, margin, 150, 42, undefined, 'FAST');
    } catch { /* ignore bad image */ }
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...BRAND.dark);
  pdf.setFontSize(14);
  pdf.text('Tri Coast Renovations', margin, margin + 56);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...BRAND.muted);
  pdf.setFontSize(9);
  pdf.text('Billable Commissions Report', margin, margin + 70);

  // right-aligned report meta
  const reportDate = `Generated ${format(new Date(), 'MMM d, yyyy')}`;
  pdf.setFontSize(9);
  pdf.text(reportDate, pageW - margin, margin + 70, { align: 'right' });

  // brand rule
  pdf.setDrawColor(...BRAND.primary);
  pdf.setLineWidth(2);
  pdf.line(margin, margin + 80, pageW - margin, margin + 80);

  // --- Consultant block ---
  let y = margin + 102;
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(11);
  pdf.text('Consultant', margin, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...BRAND.muted);
  pdf.setFontSize(10);
  const name = user?.full_name || '—';
  const email = user?.email || '';
  pdf.text(name, margin, y + 14);
  if (email) pdf.text(email, margin, y + 27);
  if (user?.gst_number) pdf.text(`GST / Tax #: ${user.gst_number}`, margin, y + 40);

  // summary on the right
  const itemCount = items.length;
  const total = items.reduce((s, i) => s + (i.commission || 0), 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...BRAND.dark);
  pdf.setFontSize(11);
  pdf.text('Total Billable', pageW - margin, y, { align: 'right' });
  pdf.setFontSize(16);
  pdf.setTextColor(...BRAND.primary);
  pdf.text(money(total), pageW - margin, y + 18, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...BRAND.muted);
  pdf.setFontSize(9);
  pdf.text(`${itemCount} payment stage${itemCount === 1 ? '' : 's'}`, pageW - margin, y + 33, { align: 'right' });

  // --- Table ---
  y += 52;
  const tableX = margin;
  const tableW = pageW - margin * 2;
  // Raw preferred widths — scaled below to guarantee they fit tableW exactly.
  const rawCols = [
    { label: 'Quote #',     w: 60,  align: 'left',  get: (i) => i.quoteNumber || '' },
    { label: 'Customer',    w: 104, align: 'left',  get: (i) => i.customerName || '' },
    { label: 'Renovation',  w: 82,  align: 'left',  get: (i) => i.renovationType || '' },
    { label: 'Store',       w: 44,  align: 'left',  get: (i) => i.store || '' },
    { label: 'Job Total',   w: 62,  align: 'right', get: (i) => money(i.jobTotal) },
    { label: 'Stage',       w: 74,  align: 'left',  get: (i) => i.paymentLabel || '' },
    { label: 'Commission',  w: 58,  align: 'right', get: (i) => money(i.commission) },
    { label: 'Verified',    w: 52,  align: 'left',  get: (i) => fmtDateShort(i.verifiedDate) },
  ];
  const rawSum = rawCols.reduce((s, c) => s + c.w, 0);
  const scale = tableW / rawSum;
  const cols = rawCols.map((c) => ({ ...c, w: c.w * scale }));
  const rowH = 22;
  const headerH = 24;

  const drawHeader = () => {
    pdf.setFillColor(...BRAND.headerBg);
    pdf.rect(tableX, y, tableW, headerH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(...BRAND.headerText);
    let x = tableX + 6;
    cols.forEach((c) => {
      pdf.text(String(c.label), c.align === 'right' ? x + c.w - 6 : x, y + 15, { align: c.align === 'right' ? 'right' : 'left' });
      x += c.w;
    });
    y += headerH;
  };
  drawHeader();

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  // Approx. char width for 9pt helvetica ≈ 4.6pt; leave 6pt padding each side.
  const charW = 4.6;
  const cellLimit = (w) => Math.max(4, Math.floor((w - 12) / charW));

  items.forEach((item, idx) => {
    if (y + rowH > pageH - margin - 30) {
      pdf.addPage();
      y = margin;
      drawHeader();
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
    }
    if (idx % 2 === 1) {
      pdf.setFillColor(...BRAND.rowAlt);
      pdf.rect(tableX, y, tableW, rowH, 'F');
    }
    pdf.setTextColor(0, 0, 0);
    let x = tableX + 6;
    cols.forEach((c) => {
      const val = c.get(item);
      const text = String(val ?? '');
      const limit = cellLimit(c.w);
      const display = text.length > limit ? text.slice(0, limit - 1) + '…' : text;
      pdf.text(display, c.align === 'right' ? x + c.w - 6 : x, y + 15, { align: c.align === 'right' ? 'right' : 'left' });
      x += c.w;
    });
    // row separator
    pdf.setDrawColor(...BRAND.border);
    pdf.setLineWidth(0.5);
    pdf.line(tableX, y + rowH, tableX + tableW, y + rowH);
    y += rowH;
  });

  // --- Total row ---
  if (y + rowH > pageH - margin) {
    pdf.addPage();
    y = margin;
  }
  pdf.setFillColor(...BRAND.totalBg);
  pdf.rect(tableX, y, tableW, headerH, 'F');
  pdf.setDrawColor(...BRAND.primary);
  pdf.setLineWidth(1);
  pdf.line(tableX, y, tableX + tableW, y);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...BRAND.dark);
  pdf.setFontSize(10);
  // "Total" label spans up to the Commission column
  let x = tableX + 6;
  for (let i = 0; i < 5; i++) x += cols[i].w;
  pdf.text('TOTAL', x + 6, y + 16);
  // commission total under the Commission column
  x += cols[5].w;
  pdf.text(money(total), x + cols[6].w - 6, y + 16, { align: 'right' });
  y += headerH;

  // --- Footer ---
  const footerY = pageH - 24;
  pdf.setDrawColor(...BRAND.border);
  pdf.setLineWidth(0.5);
  pdf.line(margin, footerY - 10, pageW - margin, footerY - 10);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...BRAND.muted);
  pdf.setFontSize(8);
  pdf.text('Tri Coast Renovations — Confidential consultant billing report', margin, footerY);
  pdf.text(`Page ${pdf.internal.getNumberOfPages()}`, pageW - margin, footerY, { align: 'right' });

  const filename = `Billable-Commissions-${format(new Date(), 'yyyy-MM-dd')}.pdf`;
  pdf.save(filename);
}