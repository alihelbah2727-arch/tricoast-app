// Branded PDF export for the Payment Price Mismatch report.
// Draws a TriCoast letterhead, a summary strip and one block per mismatched
// payment with the AI-written reason, using jsPDF directly (lazy-loaded).
import { format } from 'date-fns';

const BRAND = {
  primary: [243, 95, 32],
  ink: [20, 29, 46],
  muted: [106, 113, 129],
  border: [229, 231, 235],
  rowAlt: [248, 249, 251],
  white: [255, 255, 255],
};

const money = (v) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(Number(v) || 0);

const stamp = () => format(new Date(), 'MMM d, yyyy h:mm a');

/**
 * @param {Object} opts
 * @param {Array} opts.rows  mismatched payments: quoteNumber, customerName,
 *   contractTotal, paymentsDefined, variance, reason, detail
 * @param {Number} opts.reviewedCount  payments compared in total
 * @param {String} opts.generatedBy    name/email of whoever ran the report
 */
export async function exportPaymentMismatchPdf({ rows = [], reviewedCount = 0, generatedBy = '' }) {
  if (!rows.length) return;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;

  const netVariance = rows.reduce((sum, row) => sum + (Number(row.variance) || 0), 0);

  const columns = [
    { label: 'Quote / Customer', width: 170, align: 'left' },
    { label: 'Contract total', width: 92, align: 'right' },
    { label: 'Payments defined', width: 100, align: 'right' },
    { label: 'Variance', width: 86, align: 'right' },
    { label: 'Reason', width: contentW - (170 + 92 + 100 + 86), align: 'left' },
  ];

  const drawHeader = () => {
    pdf.setFillColor(...BRAND.primary);
    pdf.rect(0, 0, pageW, 64, 'F');
    pdf.setTextColor(...BRAND.white);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text('TRI COAST RENOVATIONS', margin, 30);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text('Payment Price Mismatch Report', margin, 47);
    pdf.setFontSize(8.5);
    pdf.text(`Generated ${stamp()}`, pageW - margin, 30, { align: 'right' });
    if (generatedBy) {
      pdf.text(`By ${generatedBy}`, pageW - margin, 44, { align: 'right' });
    }
  };

  const drawTableHead = (y) => {
    pdf.setFillColor(...BRAND.ink);
    pdf.rect(margin, y, contentW, 24, 'F');
    pdf.setTextColor(...BRAND.white);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    let x = margin + 8;
    columns.forEach((col) => {
      if (col.align === 'right') {
        pdf.text(col.label.toUpperCase(), x + col.width - 8, y + 16, { align: 'right' });
      } else {
        pdf.text(col.label.toUpperCase(), x, y + 16);
      }
      x += col.width;
    });
    return y + 24;
  };

  const drawFooter = () => {
    const total = pdf.internal.getNumberOfPages();
    for (let page = 1; page <= total; page += 1) {
      pdf.setPage(page);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(...BRAND.muted);
      pdf.text(
        `Payment Price Mismatch Report · ${rows.length} mismatch${rows.length === 1 ? '' : 'es'} · Page ${page} of ${total}`,
        pageW / 2,
        pageH - 18,
        { align: 'center' }
      );
    }
  };

  drawHeader();

  // Summary strip
  let y = 84;
  const stats = [
    ['Payments reviewed', String(reviewedCount)],
    ['Mismatches', String(rows.length)],
    ['Net variance', money(netVariance)],
  ];
  const statW = contentW / stats.length;
  stats.forEach(([label, value], index) => {
    const x = margin + index * statW;
    pdf.setDrawColor(...BRAND.border);
    pdf.setFillColor(...BRAND.rowAlt);
    pdf.rect(x, y, statW - 8, 44, 'FD');
    pdf.setTextColor(...BRAND.muted);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(label.toUpperCase(), x + 10, y + 16);
    pdf.setTextColor(...BRAND.ink);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.text(value, x + 10, y + 34);
  });
  y += 60;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...BRAND.muted);
  pdf.text(
    'Every recorded payment was compared with its quote price. Only payments whose defined amounts do not match the quote are listed.',
    margin,
    y
  );
  y += 18;

  y = drawTableHead(y);

  rows.forEach((row, index) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    const quoteLines = pdf.splitTextToSize(String(row.quoteNumber || '—'), columns[0].width - 16);
    const customerLines = pdf.splitTextToSize(String(row.customerName || ''), columns[0].width - 16);
    const reasonLines = pdf.splitTextToSize(String(row.reason || 'No explanation recorded.'), columns[4].width - 16);
    const detailLines = row.detail
      ? pdf.splitTextToSize(String(row.detail), columns[4].width - 16)
      : [];

    const rowHeight =
      12 +
      quoteLines.length * 12 +
      customerLines.length * 10 +
      reasonLines.length * 11 +
      detailLines.length * 10 +
      10;

    if (y + rowHeight > pageH - 44) {
      pdf.addPage();
      drawHeader();
      y = 84;
      y = drawTableHead(y);
    }

    if (index % 2 === 1) {
      pdf.setFillColor(...BRAND.rowAlt);
      pdf.rect(margin, y, contentW, rowHeight, 'F');
    }
    pdf.setDrawColor(...BRAND.border);
    pdf.line(margin, y + rowHeight, margin + contentW, y + rowHeight);

    let x = margin + 8;
    let textY = y + 15;

    // Quote / customer
    pdf.setTextColor(...BRAND.ink);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    quoteLines.forEach((line) => {
      pdf.text(line, x, textY);
      textY += 12;
    });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...BRAND.muted);
    customerLines.forEach((line) => {
      pdf.text(line, x, textY);
      textY += 10;
    });
    x += columns[0].width;

    // Money columns
    const moneyCells = [
      money(row.contractTotal),
      money(row.paymentsDefined),
      `${Number(row.variance) > 0 ? '+' : ''}${money(row.variance)}`,
    ];
    moneyCells.forEach((cell, cellIndex) => {
      const col = columns[cellIndex + 1];
      pdf.setFont('helvetica', cellIndex === 2 ? 'bold' : 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(...(cellIndex === 2 ? BRAND.primary : BRAND.ink));
      pdf.text(cell, x + col.width - 8, y + 16, { align: 'right' });
      x += col.width;
    });

    // Reason
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...BRAND.ink);
    let reasonY = y + 15;
    reasonLines.forEach((line) => {
      pdf.text(line, x, reasonY);
      reasonY += 11;
    });
    if (detailLines.length) {
      pdf.setFontSize(7.5);
      pdf.setTextColor(...BRAND.muted);
      detailLines.forEach((line) => {
        pdf.text(line, x, reasonY);
        reasonY += 10;
      });
    }

    y += rowHeight;
  });

  drawFooter();
  pdf.save(`payment-price-mismatches-${new Date().toISOString().slice(0, 10)}.pdf`);
}