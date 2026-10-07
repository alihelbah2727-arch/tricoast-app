import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import AfsContractNotesPreview from '@/components/materialorders/AfsContractNotesPreview';

// Surfaces the AFS contract changes for a job inside the Material Order page
// as the "Contract notes preview · what changed" summary. AFS adjustments
// live as ServiceLineItems (category 'AFS Adjustment' / 'AFS Service
// Adjustment') on the AFS add-on child quote; the full original→new pricing
// for each changed material line is mirrored on that same add-on as archived
// MaterialLineItems (source 'AFS Archive'). We join the two so the preview
// can show original vs. new pricing for each changed line.

function parseChange(line) {
  // line_item_name patterns (from createAfsAddon):
  //   "Added after signing — {material}"
  //   "AFS price adjustment — {material}"
  //   "Removed after signing — {material}"
  const name = line.line_item_name || '';
  let type = 'adjusted';
  if (/^Added after signing/i.test(name)) type = 'added';
  else if (/^Removed after signing/i.test(name)) type = 'removed';
  const material = name.split('—').slice(1).join('—').trim() || name;
  // description carries "(SKU: {sku})"
  const skuMatch = (line.description || '').match(/SKU:\s*([^)\n]+)/i);
  const sku = skuMatch ? skuMatch[1].trim() : '';
  return { type, material, sku };
}

export default function AfsChangesSection({ quoteId }) {
  const { data: addons = [] } = useQuery({
    queryKey: ['afs-addons-for-material-order', quoteId],
    queryFn: async () => {
      const children = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
      return (children || []).filter((q) => q.renovation_type === 'AFS Add-on');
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
        const serviceAdjustments = (services || []).filter((s) => s.category === 'AFS Service Adjustment');
        const archives = (materials || []).filter((m) => m.source === 'AFS Archive');
        map[aid] = { adjustments, serviceAdjustments, archives };
      }));
      return map;
    },
    enabled: addonIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  if (addons.length === 0) return null;

  const rows = [];
  const allServiceAdjustments = [];
  addons.forEach((a) => {
    const { adjustments = [], serviceAdjustments = [], archives = [] } = detailByAddon[a.id] || {};
    allServiceAdjustments.push(...serviceAdjustments);

    // Match each AFS adjustment to its archived material line. A single quote
    // can carry several products that share a material name (e.g. different
    // grab-bar models, each with its own SKU), so we join on NAME + SKU first.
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
        type,
        material,
        sku: (archive && archive.sku) || sku || '',
        qty,
        original,
        newPrice,
      });
    });
  });

  if (rows.length === 0 && allServiceAdjustments.length === 0) return null;

  return <AfsContractNotesPreview rows={rows} serviceLines={allServiceAdjustments} />;
}