import * as XLSX from 'xlsx';

// Exports subcontractors with their installers flattened beneath each one row-per-installer.
// Subcontractors with no installers still emit a single row (blank installer columns).
export function exportSubcontractorsWithInstallers(subcontractors) {
  const rows = [];
  subcontractors.forEach(s => {
    const base = {
      'Subcontractor': s.name || '',
      'Trade': s.trade || '',
      'Region': s.region || '',
      'Status': s.archived ? 'Archived' : (s.is_active === false ? 'Inactive' : 'Active'),
      'Compliance': s.compliance_status || '',
      'Contact Name': s.contact_person || '',
      'Contact Email': s.email || '',
      'Contact Phone': s.phone || '',
    };
    const installers = (s.installers && s.installers.length > 0)
      ? s.installers
      : (s.installer_name
        ? [{ name: s.installer_name, trade: s.installer_trade, email: s.installer_email, phone: s.installer_phone, notes: '' }]
        : []);
    if (installers.length === 0) {
      rows.push({ ...base, 'Installer Name': '', 'Installer Trade': '', 'Installer Email': '', 'Installer Phone': '', 'Installer Notes': '' });
    } else {
      installers.forEach(inst => {
        rows.push({
          ...base,
          'Installer Name': inst.name || '',
          'Installer Trade': inst.trade || '',
          'Installer Email': inst.email || '',
          'Installer Phone': inst.phone || '',
          'Installer Notes': inst.notes || '',
        });
      });
    }
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 26 }, { wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 12 },
    { wch: 18 }, { wch: 24 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 24 }, { wch: 16 }, { wch: 30 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Subs & Installers');
  const date = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `subcontractors-installers-${date}.xlsx`);
}