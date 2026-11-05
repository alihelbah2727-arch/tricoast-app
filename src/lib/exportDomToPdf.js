// Captures a live DOM element (charts, KPI cards, tables) into a multi-page A4 PDF.
// jsPDF + html2canvas are lazy-loaded on click so the heavy libs stay out of the
// page's main chunk and can't break dynamic page imports on load.

/**
 * Rasterises a DOM element into a multi-page A4 jsPDF document.
 * Returns the jsPDF instance so callers can save it or read its base64 output.
 */
export async function buildPdfFromElement(element) {
  if (!element) return null;
  const [{ jsPDF }, html2canvasMod] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);
  const html2canvas = html2canvasMod.default || html2canvasMod;

  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    windowWidth: element.scrollWidth,
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgW = pageW;
  const imgH = (canvas.height * imgW) / canvas.width;

  let heightLeft = imgH;
  let position = 0;
  pdf.addImage(imgData, 'PNG', 0, position, imgW, imgH, undefined, 'FAST');
  heightLeft -= pageH;
  while (heightLeft > 0) {
    position -= pageH;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', 0, position, imgW, imgH, undefined, 'FAST');
    heightLeft -= pageH;
  }

  return pdf;
}

export async function exportDomToPdf(element, filename = 'analytics.pdf') {
  const pdf = await buildPdfFromElement(element);
  if (!pdf) return;
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}