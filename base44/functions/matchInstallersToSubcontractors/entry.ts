import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { read, utils } from 'npm:xlsx@0.18.5';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { file_url } = await req.json();
    if (!file_url) return Response.json({ error: 'file_url required' }, { status: 400 });

    // Fetch the Excel file
    const fileResponse = await fetch(file_url);
    const arrayBuffer = await fileResponse.arrayBuffer();
    const workbook = read(arrayBuffer, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = utils.sheet_to_json(sheet);

    // Fetch all subcontractors
    const subcontractors = await base44.entities.Subcontractor.list('name', 1000);
    
    // Build a map of subcontractor names (normalized) to IDs
    const subMap = new Map();
    subcontractors.forEach(s => {
      const normalizedName = s.name.toLowerCase().trim();
      subMap.set(normalizedName, s);
      // Also add variations
      const withoutInc = normalizedName.replace(/\b(inc|ltd|llc|corp)\b\.?/g, '').trim();
      if (withoutInc !== normalizedName) subMap.set(withoutInc, s);
    });

    const groupedMatches = [];
    const noMatches = [];
    const warnings = [];
    const unmatchedCompanies = new Map();

    data.forEach((row, idx) => {
      const companyName = String(row['Company Name'] || '').trim();
      const firstName = String(row['First Name'] || '').trim();
      const lastName = String(row['Last Name'] || '').trim();
      const badgeExpiry = row['Badge EXPIRY date'] || '';
      const cell = String(row['Cell'] || '').trim();
      const email = String(row['Email'] || '').trim();
      const trade = String(row['Type of Trade'] || 'General').trim();

      if (!companyName || !firstName) {
        warnings.push({ row: idx + 2, reason: 'Missing company name or first name' });
        return;
      }

      const installerName = `${firstName} ${lastName}`.trim();
      const normalizedCompany = companyName.toLowerCase().trim();
      
      // Try to find matching subcontractor
      let subcontractor = subMap.get(normalizedCompany);
      
      // Try without Inc/Ltd suffixes
      if (!subcontractor) {
        const withoutSuffix = normalizedCompany.replace(/\b(inc|ltd|llc|corp)\b\.?/g, '').trim();
        subcontractor = subMap.get(withoutSuffix);
      }

      // Try partial match
      if (!subcontractor) {
        for (const [key, sub] of subMap.entries()) {
          if (key.includes(normalizedCompany) || normalizedCompany.includes(key)) {
            subcontractor = sub;
            warnings.push({ 
              row: idx + 2, 
              reason: `Partial match: "${companyName}" → "${sub.name}"` 
            });
            break;
          }
        }
      }

      const installerData = {
        name: installerName,
        trade: normalizeTrade(trade),
        email,
        phone: cell,
        license_expiry: parseExpiry(badgeExpiry),
        notes: `Imported from badge list - EntuitiveID: ${row['EntuitiveID#'] || 'N/A'}`,
      };

      if (subcontractor) {
        let existing = groupedMatches.find(g => g.subcontractorId === subcontractor.id);
        if (!existing) {
          existing = {
            subcontractorId: subcontractor.id,
            subcontractorName: subcontractor.name,
            installers: [],
          };
          groupedMatches.push(existing);
        }
        existing.installers.push(installerData);
      } else {
        if (!unmatchedCompanies.has(companyName)) {
          unmatchedCompanies.set(companyName, []);
        }
        unmatchedCompanies.get(companyName).push(installerData);
      }
    });

    // Convert unmatched companies map to array
    unmatchedCompanies.forEach((installers, companyName) => {
      noMatches.push({ companyName, installers });
    });

    return Response.json({
      groupedMatches,
      noMatches,
      warnings,
      summary: {
        totalRows: data.length,
        matchedInstallers: groupedMatches.reduce((sum, g) => sum + g.installers.length, 0),
        unmatchedInstallers: noMatches.reduce((sum, n) => sum + n.installers.length, 0),
        warningsCount: warnings.length,
      },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function normalizeTrade(trade) {
  const tradeMap = {
    'general': 'Labour',
    'carpentry': 'Carpentry',
    'electrical': 'Electrical',
    'plumbing': 'Plumbing',
    'hvac': 'HVAC',
    'tile': 'Tile',
    'painting': 'Painting',
    'glass': 'Glass',
    'countertops': 'Countertops',
    'remediation': 'Remediation',
    'multiple': 'Multiple',
  };
  const normalized = trade.toLowerCase().trim();
  return tradeMap[normalized] || 'Labour';
}

function parseExpiry(expiryStr) {
  if (!expiryStr) return '';
  // Excel dates might be numbers or strings
  let dateObj;
  if (typeof expiryStr === 'number') {
    // Excel serial date
    dateObj = new Date(Math.round((expiryStr - 25569) * 86400 * 1000));
  } else {
    dateObj = new Date(expiryStr);
  }
  if (isNaN(dateObj.getTime())) return '';
  return dateObj.toISOString().split('T')[0];
}