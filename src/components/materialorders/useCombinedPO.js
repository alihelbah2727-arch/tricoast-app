import { useState } from 'react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { generateCombinedPOHtml, combinedPOTotal } from '@/lib/combinedPOHtml';

/**
 * Purchasing "Combined PO": builds + sends ONE PO holding the selected finished
 * AND rough lines. Receives everything it needs from MaterialOrder so existing
 * Finished / Rough send flows stay untouched.
 */
export default function useCombinedPO({
  id, quote, lead, creatorUser, user, queryClient, storeCatalog, targetStoreNumber, deliveryType,
  roughItems, selectedRoughIds, roughSendOverrides, setSelectedRoughIds,
  buildItemsToSend, afsSendMaterials, setSelectedMaterialIds,
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Rough lines go on the combined PO at their full quantity (store + shop).
  const buildRoughItems = () => {
    const base = selectedRoughIds.size > 0 ? roughItems.filter(i => selectedRoughIds.has(i.id)) : roughItems;
    return base.map(item => {
      const o = roughSendOverrides[item.id] || {};
      return {
        ...item,
        description: o.description ?? item.description,
        sku: o.sku ?? item.sku,
        colour: o.colour ?? item.colour,
        unit: o.unit ?? item.unit,
        notes: o.notes ?? item.notes,
        unit_price: parseFloat(o.unit_price) || 0,
        store_qty: parseInt(o.store_qty ?? item.store_qty ?? 0) || 0,
        shop_qty: parseInt(o.shop_qty ?? item.shop_qty ?? 0) || 0,
      };
    }).filter(i => (i.store_qty + i.shop_qty) > 0);
  };

  const buildPreview = (finishedItems, selectedStore, selectedVendor, customerAddress) => {
    const roughForPo = buildRoughItems();
    if (finishedItems.length + roughForPo.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">Nothing to include in this PO.</p>';
    const storeInfo = selectedStore || (targetStoreNumber ? storeCatalog.find(s => s.store_number === targetStoreNumber) : null);
    const vendorInfo = selectedVendor ? { name: selectedVendor.name, address: selectedVendor.address, contact_person: selectedVendor.contact_person, phone: selectedVendor.phone } : null;
    const quoteForPo = customerAddress != null ? { ...quote, customer_address: customerAddress } : quote;
    return generateCombinedPOHtml({ quote: quoteForPo, finishedItems, roughItems: roughForPo, storeInfo, deliveryType, leadNumber: lead?.lead_number, creatorName: creatorUser?.full_name, vendorInfo });
  };

  const onBuildPreview = (selectedStore, selectedVendor, customerAddress) =>
    buildPreview(buildItemsToSend(), selectedStore, selectedVendor, customerAddress);

  const onSend = async (primary, ccEmails, message, selectedStore, selectedVendor, customerAddress) => {
    if (!primary || !primary.trim()) { toast.error('Please enter recipient email'); return; }
    setSending(true);
    try {
      // Fresh finished list so the PO reflects every current line (same as the finished send).
      const freshAll = await queryClient.fetchQuery({
        queryKey: ['materialLines', id],
        queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
        staleTime: 0,
      });
      const freshNotSent = (freshAll || []).filter(m => m.material && !m.is_optional && !m.po_sent_date);
      const finishedItems = buildItemsToSend([...freshNotSent, ...afsSendMaterials]);
      const roughForPo = buildRoughItems();
      if (finishedItems.length + roughForPo.length === 0) { toast.error('Nothing to send'); return; }

      const total = combinedPOTotal(finishedItems, roughForPo);
      const html = buildPreview(finishedItems, selectedStore, selectedVendor, customerAddress);
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const body = `<p>Please find the attached Combined Purchase Order for quote <strong>${quote.quote_number}</strong>.</p>${messageBlock}<p><strong>Customer:</strong> ${quote.customer_name}<br/><strong>Finished items:</strong> ${finishedItems.length} · <strong>Rough items:</strong> ${roughForPo.length}<br/><strong>Total Amount:</strong> $${total.toFixed(2)}</p><p>Best regards,<br/>Tri Coast Renovations</p>`;
      const allRecipients = [primary.trim(), ...(ccEmails || []).filter(e => e && e.trim())];
      const subject = `Combined Purchase Order ${quote.quote_number} - ${quote.customer_name}`;

      await base44.functions.invoke('sendPOEmail', {
        to: allRecipients, subject, body, po_html: html,
        po_filename: `CombinedPO-${quote.quote_number}.html`,
        reply_to: user?.email, from_name: user?.full_name,
        quote_id: id, quote_number: quote.quote_number, customer_name: quote.customer_name,
      });

      // Mark finished lines sent (rough items have no sent flag — same as the rough PO flow).
      const now = new Date().toISOString();
      await Promise.all(finishedItems.map(m => {
        const targetId = m._afs ? m._archiveId : m.id;
        if (!targetId) return Promise.resolve();
        return base44.entities.MaterialLineItem.update(targetId, { po_sent_date: now, po_sent_to: primary.trim() });
      }));
      queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
      queryClient.invalidateQueries({ queryKey: ['afs-detail-for-material-order'] });

      await base44.entities.EmailLog.create({
        type: 'purchase_order', quote_id: id, quote_number: quote.quote_number, customer_name: quote.customer_name,
        recipients: allRecipients.join(', '), subject, sent_by_email: user?.email || 'system', status: 'success',
        details: `Combined PO — ${finishedItems.length} finished + ${roughForPo.length} rough — Total: $${total.toFixed(2)}`,
      });

      toast.success(`Combined PO sent to ${allRecipients.join(', ')}`);
      setOpen(false);
      setSelectedMaterialIds(new Set());
      setSelectedRoughIds(new Set());
    } catch {
      toast.error('Failed to send Combined PO');
    } finally {
      setSending(false);
    }
  };

  return { open, setOpen, sending, buildRoughItems, onBuildPreview, onSend };
}