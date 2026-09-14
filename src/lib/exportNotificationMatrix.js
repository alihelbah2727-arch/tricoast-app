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

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 32;
  const nameColW = 168;
  const typeColW = 60;
  const roleCols = roles.length;
  const tableW = pageW - margin * 2;
  const roleColW = (tableW - nameColW - typeColW) / roleCols;
  const rowH = 16;
  const headerH = 46;

  const channelLabel = (ch) => {
    const has = (arr, v) => Array.isArray(arr) && arr.includes(v);
    const e = has(ch, 'email');
    const a = has(ch, 'in_app');
    if (e && a) return 'Email + In-App';
    if (e) return 'Email';
    if (a) return 'In-App';
    return '—';
  };

  // Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(30, 42, 74);
  pdf.text('Notification Rules — Role Matrix', margin, margin + 4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(110, 110, 110);
  pdf.text(`Generated ${new Date().toLocaleString()}`, margin, margin + 18);

  // Total count badge (outlined)
  const total = rules.length;
  const countLabel = `${total} notification${total === 1 ? '' : 's'}`;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  const badgeW = pdf.getTextWidth(countLabel) + 16;
  const badgeH = 16;
  const badgeX = pageW - margin - badgeW;
  const badgeY = margin + 8;
  pdf.setDrawColor(30, 42, 74);
  pdf.setLineWidth(1);
  pdf.roundedRect(badgeX, badgeY, badgeW, badgeH, 3, 3, 'S');
  pdf.setTextColor(30, 42, 74);
  pdf.text(countLabel, badgeX + 8, badgeY + 11);

  const tableTop = margin + 30;

  // Column header (role names, rotated 45deg)
  pdf.setFillColor(30, 42, 74);
  pdf.rect(margin, tableTop, tableW, headerH, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text('Notification', margin + 6, tableTop + 14);
  pdf.text('Type', margin + nameColW + 6, tableTop + 14);
  // Divider between name and type column
  pdf.setDrawColor(255, 255, 255);
  pdf.line(margin + nameColW, tableTop, margin + nameColW, tableTop + headerH);
  pdf.setFontSize(7);
  roles.forEach((r, i) => {
    const x = margin + nameColW + typeColW + i * roleColW + roleColW / 2;
    const lines = pdf.splitTextToSize(r.label, roleColW - 4);
    pdf.text(lines, x, tableTop + 6, { align: 'center', baseline: 'top' });
  });

  let y = tableTop + headerH;
  const colText = (txt, x, yPt, opts) => pdf.text(String(txt), x, yPt, opts);

  // Group rules by category in the given order
  const grouped = {};
  for (const cat of categories) grouped[cat.name] = [];
  for (const rule of rules) {
    const cat = rule._category;
    if (cat && grouped[cat]) grouped[cat].push(rule);
  }

  for (const cat of categories) {
    const catRules = grouped[cat.name] || [];
    if (catRules.length === 0) continue;

    // Category band
    if (y + rowH > pageH - margin) { pdf.addPage(); y = margin; }
    pdf.setFillColor(226, 232, 240);
    pdf.rect(margin, y, tableW, rowH, 'F');
    pdf.setTextColor(30, 42, 74);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    colText(cat.name.toUpperCase(), margin + 6, y + 11);
    y += rowH;

    for (const rule of catRules) {
      if (y + rowH > pageH - margin) { pdf.addPage(); y = margin; }
      const off = rule.enabled ? 0 : 0.45;
      pdf.setFillColor(255, 255, 255);
      pdf.rect(margin, y, tableW, rowH, 'F');
      pdf.setDrawColor(235, 235, 235);
      pdf.rect(margin, y, tableW, rowH, 'S');

      pdf.setTextColor(rule.enabled ? 30 : 150, rule.enabled ? 30 : 150, rule.enabled ? 74 : 150);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      const label = rule.label.length > 42 ? rule.label.slice(0, 40) + '…' : rule.label;
      colText(label, margin + 6, y + 11);

      // Type (delivery channel)
      const ch = channelLabel(rule.channels);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(70, 70, 120);
      colText(ch, margin + nameColW + 6, y + 11);

      // Divider
      pdf.setDrawColor(235, 235, 235);
      pdf.line(margin + nameColW, y, margin + nameColW, y + rowH);

      roles.forEach((r, i) => {
        const on = rule.enabled && (rule.enabled_roles || []).includes(r.value);
        const cx = margin + nameColW + typeColW + i * roleColW + roleColW / 2;
        if (on) {
          pdf.setTextColor(22, 138, 74);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9);
          colText('✓', cx, y + 11, { align: 'center' });
        }
      });
      y += rowH;
    }
    y += 2;
  }

  // Legend footer on last page
  if (y + 24 > pageH - margin) { pdf.addPage(); y = margin; }
  y += 6;
  pdf.setDrawColor(200, 200, 200);
  pdf.line(margin, y, pageW - margin, y);
  y += 14;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(110, 110, 110);
  pdf.text('✓ = role receives this notification. Greyed rows are disabled.', margin, y);
  // Role abbreviation legend
  let lx = margin;
  const legendEntries = roles.map(r => `${ROLE_ABBR[r.value] || r.label} = ${r.label}`);
  pdf.setFontSize(7);
  legendEntries.forEach((e, idx) => {
    const seg = e + (idx < legendEntries.length - 1 ? '   ' : '');
    const w = pdf.getTextWidth(seg);
    if (lx + w > pageW - margin) { lx = margin; y += 11; }
    pdf.text(seg, lx, y);
    lx += w;
  });

  pdf.save('notification-role-matrix.pdf');
}