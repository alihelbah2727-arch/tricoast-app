import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const CSV_URL = 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/dd88261f0_Services-AlbertaMay242026.csv';

    const resp = await fetch(CSV_URL);
    const buffer = await resp.arrayBuffer();
    // Decode with latin1 to handle non-UTF8 bytes safely
    const text = new TextDecoder('latin1').decode(buffer);

    const lines = text.split('\n');
    const headers = parseCSVLine(lines[0]);

    // Map CSV headers to entity fields
    const headerMap = {
      'ServiceNumber': 'service_number',
      'Renovation type': 'renovation_type',
      'Title': 'title',
      'Line item': 'line_item',
      'Description': 'description',
      'Unit Price': 'unit_price',
      'Region': 'region',
      'Plumbing': 'plumbing',
      'Labour': 'labour',
      'Electrical': 'electrical',
      'HVAC': 'hvac',
      'Plumbing Description': 'plumbing_description',
      'Labor Description': 'labour_description',
      'Electrical Description': 'electrical_description',
      'HVAC Description': 'hvac_description',
    };

    const records = [];
    let i = 1;
    while (i < lines.length) {
      // Collect multi-line records (CSV fields can span multiple lines)
      let rawLine = lines[i];
      while (i < lines.length - 1 && countQuotes(rawLine) % 2 !== 0) {
        i++;
        rawLine += '\n' + lines[i];
      }
      i++;

      if (!rawLine.trim()) continue;

      const values = parseCSVLine(rawLine);
      if (values.length < 7) continue;

      const record = {};
      headers.forEach((h, idx) => {
        const field = headerMap[h.trim()];
        if (!field) return;
        let val = values[idx] !== undefined ? values[idx].trim() : '';
        // Parse numeric fields
        if (['unit_price', 'plumbing', 'labour', 'electrical', 'hvac'].includes(field)) {
          // Remove commas from numbers like "1,100"
          val = val.replace(/,/g, '');
          const num = parseFloat(val);
          record[field] = isNaN(num) ? 0 : num;
        } else {
          record[field] = val;
        }
      });

      // Skip rows with no line_item and no unit_price
      if (!record.line_item && !record.unit_price) continue;

      // Normalize region to trim trailing spaces
      if (record.region) record.region = record.region.trim();

      records.push(record);
    }

    // Fetch existing Alberta records to prevent duplicates
    const existing = await base44.asServiceRole.entities.Services.filter({ region: 'Alberta' }, 'service_number', 2000);
    const existingKeys = new Set(
      existing.map(e => [e.service_number || '', (e.description || '').trim(), e.renovation_type || ''].join('|||'))
    );

    const newRecords = records.filter(r => {
      const k = [r.service_number || '', (r.description || '').trim(), r.renovation_type || ''].join('|||');
      return !existingKeys.has(k);
    });

    // Bulk insert in batches of 200
    let inserted = 0;
    const batchSize = 200;
    for (let b = 0; b < newRecords.length; b += batchSize) {
      const batch = newRecords.slice(b, b + batchSize);
      await base44.asServiceRole.entities.Services.bulkCreate(batch);
      inserted += batch.length;
    }

    return Response.json({ success: true, inserted, skipped: records.length - newRecords.length, total: records.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function countQuotes(str) {
  let count = 0;
  let inEscape = false;
  for (const ch of str) {
    if (ch === '"' && !inEscape) count++;
    inEscape = false;
  }
  return count;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}