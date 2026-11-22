import * as XLSX from 'xlsx';

// Exports subcontractors with their installers flattened beneath each one row-per-installer.
// Subcontractors with no installers still emit a single row (blank installer columns).
// Includes expiry dates for liability insurance, WSIB, license and HD badge where available.
export function exportSubcontractorsWithInstallers(subcontractors) {
  const rows = [];
  subcontractors.filter(s => !s.archived).forEach(s => {
    const base = {
      'Subcontractor': s.name || '',
      'Trade': s.trade || '',
      'Region': s.region || '',
      'Status': s.archived ? 'Archived' : (s.is_active === false ? 'Inactive' : 'Active'),
      'Compliance': s.compliance_status || '',
      'Contact Name': s.contact_person || '',
      'Contact Email': s.email || '',
      'Contact Phone': s.phone || '',
      'Liability Insurance Expiry': s.liability_insurance_expiry || '',
      'WSIB Expiry': s.wsib_expiry || '',
    };
    const installers = (s.installers && s.installers.length > 0)
      ? s.installers
      : (s.installer_name
        ? [{ name: s.installer_name, trade: s.installer_trade, email: s.installer_email, phone: s.installer_phone, notes: '' }]
        : []);
    if (installers.length === 0) {
      rows.push({ ...base, 'Installer Name': '', 'Installer Trade': '', 'Installer Email': '', 'Installer Phone': '', 'Installer License Expiry': '', 'Installer HD Badge Expiry': '', 'Installer Notes': '' });
    } else {
      installers.forEach(inst => {
        const badgeExpiry = inst.home_depot_badges && inst.home_depot_badges.length > 0
          ? inst.home_depot_badges.map(b => b.expiry_date).filter(Boolean).join('; ')
          : (inst.home_depot_badge_expiry || '');
        rows.push({
          ...base,
          'Installer Name': inst.name || '',
          'Installer Trade': inst.trade || '',
          'Installer Email': inst.email || '',
          'Installer Phone': inst.phone || '',
          'Installer License Expiry': inst.license_expiry || '',
          'Installer HD Badge Expiry': badgeExpiry,
          'Installer Notes': inst.notes || '',
        });
      });
    }
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 26 }, { wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 12 },
    { wch: 18 }, { wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 14 },
    { wch: 18 }, { wch: 14 }, { wch: 24 }, { wch: 16 }, { wch: 18 }, { wch: 30 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Subs & Installers');
  const date = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `subcontractors-installers-${date}.xlsx`);
}