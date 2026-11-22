import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// Shared AFS-change fetch + join for the Material Order page.
// Uses the SAME query keys as AfsChangesSection so the two components share
// one react-query cache (no duplicate network calls) and stay in sync after
// inline edits (AfsChangesSection invalidates ['afs-detail-for-material-order']).

function parseChange(line) {
  const name = line.line_item_name || '';
  let type = 'adjusted';
  if (/^Added after signing/i.test(name)) type = 'added';
  else if (/^Removed after signing/i.test(name)) type = 'removed';
  const material = name.split('—').slice(1).join('—').trim() || name;
  const skuMatch = (line.description || '').match(/SKU:\s*([^)\n]+)/i);
  const sku = skuMatch ? skuMatch[1].trim() : '';
  return { type, material, sku };
}

export function useAfsChanges(quoteId) {
  const { data: addons = [] } = useQuery({
    queryKey: ['afs-addons-for-material-order', quoteId],
    queryFn: async () => {
      const children = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
      return (children || []).filter((q) => q.renovation_type === 'AFS Add-on' && !q.is_deleted);
    },
    enabled: !!quoteId,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const addonIds = addons.map((a) => a.id);

  const { data: detailByAddon = {} } = useQuery({
    queryKey: ['afs-detail-for-material-order', addonIds],
    queryFn: async () => {
      const map = {};
      await Promise.all(addonIds.map(async (aid) => {
        const [services, materials] = await Promise.all([
          base44.entities.ServiceLineItem.filter({ quote_id: aid }),
          base44.entities.MaterialLineItem.filter({ quote_id: aid }),
        ]);
        const adjustments = (services || []).filter((s) => s.category === 'AFS Adjustment');
        const archives = (materials || []).filter((m) => m.source === 'AFS Archive');
        map[aid] = { adjustments, archives };
      }));
      return map;
    },
    enabled: addonIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const rows = [];
  addons.forEach((a) => {
    const { adjustments = [], archives = [] } = detailByAddon[a.id] || {};
    const archiveByNameSku = {};
    const archiveByName = {};
    const place = (bucket, key, m) => {
      const prev = bucket[key];
      if (!prev) { bucket[key] = m; return; }
      const candHasPrice = Number(m.price_per_unit_sold || 0) > 0;
      const prevHasPrice = Number(prev.price_per_unit_sold || 0) > 0;
      if (candHasPrice && !prevHasPrice) bucket[key] = m;
    };
    archives.forEach((m) => {
      const name = (m.material || '').trim().toLowerCase();
      if (!name) return;
      const sku = (m.sku || '').trim().toLowerCase();
      if (sku) place(archiveByNameSku, `${name}|${sku}`, m);
      place(archiveByName, name, m);
    });

    adjustments.forEach((s) => {
      const { type, material, sku } = parseChange(s);
      const nameKey = material.trim().toLowerCase();
      const skuKey = (sku || '').trim().toLowerCase();
      let archive = skuKey ? (archiveByNameSku[`${nameKey}|${skuKey}`] || null) : null;
      if (!archive) {
        const sameName = archives.filter((m) => (m.material || '').trim().toLowerCase() === nameKey);
        if (sameName.length === 1) {
          archive = sameName[0];
        } else if (sameName.length > 1) {
          const approved = Number(s.approved_unit_price || 0);
          archive = sameName.find((m) => approved > 0 && Number(m.price_per_unit_sold || 0) === approved)
            || sameName.find((m) => Number(m.price_per_unit_sold || 0) > 0)
            || sameName[0];
        } else {
          archive = archiveByName[nameKey] || null;
        }
      }
      const original = archive
        ? Number(archive.retail) > 0 ? Number(archive.retail) : Number(archive.total_allowance || 0)
        : (type === 'removed' ? Math.abs(Number(s.total_price || s.unit_price || 0)) : 0);
      const newPrice = archive ? Number(archive.price_per_unit_sold || 0) : 0;
      const qty = archive ? Number(archive.quantity || 1) : 1;
      rows.push({
        id: s.id,
        archiveId: archive ? archive.id : null,
        addonId: a.id,
        addonNumber: a.quote_number,
        // Which add-on created this change, so the final PO list can apply the
        // changes oldest → newest and let the latest one win on a line.
        addonCreated: a.created_date || '',
        type,
        material,
        sku: (archive && archive.sku) || sku || '',
        // The archived MaterialLineItem holds the latest configured description
        // (the configurator writes the updated description there). Fall back to
        // the service description only for older rows without an archive.
        description: (archive && archive.description) || (s.description || '').replace(/^Added after signing — .* \|\| /, '').replace(/^Charge — .* \|\| /, '').replace(/^Credit — .* \|\| /, '').replace(/^Removed after signing — .* \|\| /, '') || '',
        qty,
        original,
        newPrice,
        // Sold-contract originals (persisted on the AFS archive row) so the PO
        // can show a field-by-field before/after on the original material line.
        origMaterial: (archive && archive.orig_material) || '',
        origSku: (archive && archive.orig_sku) || '',
        origDescription: (archive && archive.orig_description) || '',
        origQty: archive ? Number(archive.orig_quantity || 0) : 0,
        newUnitPrice: archive ? Number(archive.price_per_unit_sold || 0) : 0,
        amount: Number(s.total_price || s.unit_price || 0),
        archiveSent: !!(archive && archive.po_sent_date),
      });
    });
  });

  // Oldest add-on first: when several add-ons touch the same line, the newest wins.
  rows.sort((a, b) => String(a.addonCreated).localeCompare(String(b.addonCreated)));

  return { addons, rows };
}