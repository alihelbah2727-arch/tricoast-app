import * as XLSX from 'xlsx';

/**
 * Export one or more sheets to an .xlsx file (downloads in the browser).
 *
 * @param {string} filename - base filename (extension added if missing)
 * @param {Array<{name?: string, headers?: string[], rows: any[][]|object[]}>} sheets
 *   - If `headers` is provided and rows[0] is an array, rows are treated as
 *     arrays-of-arrays (AOA) and headers become the first row.
 *   - If `headers` is provided and rows[0] is an object, each row is projected
 *     to those headers (in order); missing keys become ''.
 *   - If `headers` is omitted, rows are written as-is (json_to_sheet).
 */
export function exportToExcel(filename, sheets) {
  const wb = XLSX.utils.book_new();
  (Array.isArray(sheets) ? sheets : [sheets]).forEach((sheet) => {
    let ws;
    const rows = sheet.rows || [];
    const isAOA = Array.isArray(rows[0]);
    if (sheet.headers && isAOA) {
      ws = XLSX.utils.aoa_to_sheet([sheet.headers, ...rows]);
    } else if (sheet.headers) {
      const data = rows.map((r) => {
        const o = {};
        sheet.headers.forEach((h) => { o[h] = r?.[h] ?? ''; });
        return o;
      });
      ws = XLSX.utils.json_to_sheet(data, { header: sheet.headers });
    } else {
      ws = XLSX.utils.json_to_sheet(rows);
    }
    // Auto-size columns roughly from content length
    const colWidths = [];
    const aoa = sheet.headers && isAOA ? [sheet.headers, ...rows] : (isAOA ? rows : []);
    if (sheet.headers && isAOA) {
      aoa.forEach((rowArr) => {
        rowArr.forEach((cell, i) => {
          const len = String(cell ?? '').length;
          colWidths[i] = Math.max(colWidths[i] || 0, Math.min(len + 2, 50));
        });
      });
      ws['!cols'] = colWidths.map((w) => ({ wch: w }));
    }
    XLSX.utils.book_append_sheet(wb, ws, (sheet.name || 'Sheet1').slice(0, 31));
  });
  const name = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, name);
}