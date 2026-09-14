/**
 * Generates a PDF matrix showing which roles receive which notifications.
 * Rows = notification rules (grouped by category), Columns = roles.
 * A ✓ marks that a role is enabled for that notification.
 */
export async function exportNotificationMatrixPdf(rules, roles, categories) {
  const { jsPDF } = await import('jspdf');

  const ROLE_ABBR = {
    admin: 'Admin',
    finance: 'Finance',
    contract_admin: 'Contract Ad',
    scheduling: 'Sched',
    sales_manager: 'Sales Mgr',
    user: 'Sales Rep',
    po_orderer: 'PO Order',
    project_manager: 'PM',
    data_admin: 'Data Ad',
    contractor: 'Contract',
    subcontractor: 'Subcon',
    hr: 'HR',
  };

  // Brand palette
  const NAVY = [30, 42, 74];
  const ORANGE = [230, 92, 40];
  const GREEN = [22, 138, 74];
  const SLATE = [100, 116, 139];
  const INK = [51, 65, 85];
  const LINE = [226, 232, 240];
  const BAND = [248, 244, 240];      // warm tint for category bands
  const ZEBRA = [250, 250, 252];     // alternating row tint
  const DISABLED_BG = [244, 244, 246];

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 36;
  const nameColW = 178;
  const typeColW = 72;
  const roleCols = roles.length;
  const tableW = pageW - margin * 2;
  const roleColW = (tableW - nameColW - typeColW) / roleCols;
  const rowH = 18;
  const headerH = 52;

  const channelMeta = (ch) => {
    const has = (arr, v) => Array.isArray(arr) && arr.includes(v);
    const e = has(ch, 'email');
    const a = has(ch, 'in_app');
    if (e && a) return { label: 'Email + In-App', bg: [33, 91, 166], fg: [255, 255, 255] };
    if (e) return { label: 'Email', bg: [33, 91, 166], fg: [255, 255, 255] };
    if (a) return { label: 'In-App', bg: [124, 58, 237], fg: [255, 255, 255] };
    return { label: '—', bg: [229, 231, 235], fg: SLATE };
  };

  // ---- Header block -------------------------------------------------------
  // Accent bar
  pdf.setFillColor(...ORANGE);
  pdf.rect(0, 0, pageW, 4, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.setTextColor(...NAVY);
  pdf.text('Notification Rules — Role Matrix', margin, margin);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...SLATE);
  pdf.text(`Generated ${new Date().toLocaleString()}`, margin, margin + 13);

  // Count + active badges
  const total = rules.length;
  const active = rules.filter(r => r.enabled).length;
  const drawBadge = (label, x, bg, fg) => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    const w = pdf.getTextWidth(label) + 18;
    pdf.setFillColor(...bg);
    pdf.roundedRect(x, margin - 10, w, 18, 9, 9, 'F');
    pdf.setTextColor(...fg);
    pdf.text(label, x + 9, margin + 2);
    return x + w + 8;
  };
  let bx = pageW - margin;
  bx = drawBadge(`${active} active`, bx - (pdf.getTextWidth(`${active} active`) + 18), GREEN, [255, 255, 255]) - 8;
  drawBadge(`${total} total`, bx - (pdf.getTextWidth(`${total} total`) + 18), NAVY, [255, 255, 255]);

  const tableTop = margin + 26;

  // ---- Column header (role names) ----------------------------------------
  pdf.setFillColor(...NAVY);
  pdf.roundedRect(margin, tableTop, tableW, headerH, 6, 6, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text('Notification', margin + 8, tableTop + 14);
  pdf.text('Channel', margin + nameColW + 8, tableTop + 14);

  // Subtle dividers in header
  pdf.setDrawColor(255, 255, 255, 0.25);
  pdf.setLineWidth(0.5);
  pdf.line(margin + nameColW, tableTop + 4, margin + nameColW, tableTop + headerH - 4);
  pdf.line(margin + nameColW + typeColW, tableTop + 4, margin + nameColW + typeColW, tableTop + headerH - 4);

  pdf.setFontSize(7);
  roles.forEach((r, i) => {
    const x = margin + nameColW + typeColW + i * roleColW + roleColW / 2;
    const lines = pdf.splitTextToSize(r.label, roleColW - 4);
    pdf.text(lines, x, tableTop + 8, { align: 'center', baseline: 'top' });
    if (i > 0) {
      pdf.setDrawColor(255, 255, 255, 0.18);
      pdf.line(
        margin + nameColW + typeColW + i * roleColW,
        tableTop + 6,
        margin + nameColW + typeColW + i * roleColW,
        tableTop + headerH - 6
      );
    }
  });

  let y = tableTop + headerH + 2;
  const colText = (txt, x, yPt, opts) => pdf.text(String(txt), x, yPt, opts);

  // Group rules by category in the given order
  const grouped = {};
  for (const cat of categories) grouped[cat.name] = [];
  for (const rule of rules) {
    const cat = rule._category;
    if (cat && grouped[cat]) grouped[cat].push(rule);
  }

  const ensureSpace = (need) => {
    if (y + need > pageH - margin - 22) { pdf.addPage(); y = margin; }
  };

  for (const cat of categories) {
    const catRules = grouped[cat.name] || [];
    if (catRules.length === 0) continue;

    // Category band
    ensureSpace(rowH + 2);
    pdf.setFillColor(...BAND);
    pdf.roundedRect(margin, y, tableW, rowH, 4, 4, 'F');
    pdf.setFillColor(...ORANGE);
    pdf.rect(margin, y, 3, rowH, 'F');
    pdf.setTextColor(...NAVY);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    colText(cat.name.toUpperCase(), margin + 10, y + 12);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(...SLATE);
    colText(`${catRules.length}`, pageW - margin - 8, y + 12, { align: 'right' });
    y += rowH + 2;

    let rowIdx = 0;
    for (const rule of catRules) {
      ensureSpace(rowH);
      const off = rule.enabled ? 0 : 0.55;

      // Row background
      if (!rule.enabled) {
        pdf.setFillColor(...DISABLED_BG);
        pdf.rect(margin, y, tableW, rowH, 'F');
      } else if (rowIdx % 2 === 1) {
        pdf.setFillColor(...ZEBRA);
        pdf.rect(margin, y, tableW, rowH, 'F');
      } else {
        pdf.setFillColor(255, 255, 255);
        pdf.rect(margin, y, tableW, rowH, 'F');
      }

      // Bottom border
      pdf.setDrawColor(...LINE);
      pdf.setLineWidth(0.5);
      pdf.line(margin, y + rowH, margin + tableW, y + rowH);

      // Notification name
      pdf.setTextColor(rule.enabled ? INK[0] : 170, rule.enabled ? INK[1] : 170, rule.enabled ? INK[2] : 170);
      pdf.setFont('helvetica', rule.enabled ? 'normal' : 'italic');
      pdf.setFontSize(8);
      const label = rule.label.length > 46 ? rule.label.slice(0, 44) + '…' : rule.label;
      colText(label, margin + 8, y + 12);

      // Divider
      pdf.setDrawColor(...LINE);
      pdf.line(margin + nameColW, y + 2, margin + nameColW, y + rowH - 2);

      // Channel chip
      const meta = channelMeta(rule.channels);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      const chipW = pdf.getTextWidth(meta.label) + 10;
      const chipX = margin + nameColW + 8;
      const chipY = y + 4;
      const chipH = 11;
      if (rule.enabled) {
        pdf.setFillColor(...meta.bg);
      } else {
        pdf.setFillColor(229, 231, 235);
      }
      pdf.roundedRect(chipX, chipY, Math.min(chipW, typeColW - 16), chipH, 5.5, 5.5, 'F');
      pdf.setTextColor(rule.enabled ? meta.fg[0] : SLATE[0], rule.enabled ? meta.fg[1] : SLATE[1], rule.enabled ? meta.fg[2] : SLATE[2]);
      colText(meta.label, chipX + 5, chipY + 8);

      pdf.setDrawColor(...LINE);
      pdf.line(margin + nameColW + typeColW, y + 2, margin + nameColW + typeColW, y + rowH - 2);

      // Role checkmarks
      roles.forEach((r, i) => {
        const on = rule.enabled && (rule.enabled_roles || []).includes(r.value);
        const cx = margin + nameColW + typeColW + i * roleColW + roleColW / 2;
        const cy = y + rowH / 2;
        if (on) {
          pdf.setFillColor(...GREEN);
          pdf.circle(cx, cy, 4.2, 'F');
          pdf.setTextColor(255, 255, 255);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.5);
          colText('✓', cx, cy + 2.4, { align: 'center' });
        } else {
          pdf.setDrawColor(...LINE);
          pdf.setLineWidth(0.5);
          pdf.circle(cx, cy, 2.6, 'S');
        }
      });
      y += rowH;
      rowIdx++;
    }
    y += 5;
  }

  // ---- Footer / legend ----------------------------------------------------
  const drawFooter = (footerY) => {
    pdf.setDrawColor(...LINE);
    pdf.setLineWidth(0.5);
    pdf.line(margin, footerY, pageW - margin, footerY);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...INK);
    pdf.text('Legend', margin, footerY + 13);

    // ✓ swatch
    let lx = margin + 42;
    pdf.setFillColor(...GREEN);
    pdf.circle(lx + 3, footerY + 10, 4.2, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.text('✓', lx + 3, footerY + 12.4, { align: 'center' });
    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text('role receives this notification', lx + 12, footerY + 13);

    // Empty swatch
    lx = margin + 230;
    pdf.setDrawColor(...LINE);
    pdf.circle(lx + 3, footerY + 10, 2.6, 'S');
    pdf.text('role not enabled', lx + 12, footerY + 13);

    // Disabled note
    lx = margin + 350;
    pdf.setFillColor(...DISABLED_BG);
    pdf.rect(lx, footerY + 5, 12, 10, 'F');
    pdf.text('greyed row = notification disabled', lx + 18, footerY + 13);

    // Role abbreviation legend (wrapped)
    let rx = margin;
    let ry = footerY + 30;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(...NAVY);
    pdf.text('Roles:', margin, ry);
    rx = margin + pdf.getTextWidth('Roles: ') + 4;
    const legendEntries = roles.map(r => `${ROLE_ABBR[r.value] || r.label} = ${r.label}`);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...SLATE);
    legendEntries.forEach((e, idx) => {
      const seg = e + (idx < legendEntries.length - 1 ? '   ·   ' : '');
      const w = pdf.getTextWidth(seg);
      if (rx + w > pageW - margin) { rx = margin; ry += 11; }
      pdf.text(seg, rx, ry);
      rx += w;
    });
  };

  if (y + 60 > pageH - margin) { pdf.addPage(); y = margin; }
  drawFooter(y + 6);

  // ---- Page numbers -------------------------------------------------------
  const pages = pdf.internal.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(...SLATE);
    pdf.text(`Page ${p} of ${pages}`, pageW - margin, pageH - 14, { align: 'right' });
  }

  pdf.save('notification-role-matrix.pdf');
}