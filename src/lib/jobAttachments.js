import { base44 } from '@/api/base44Client';

/**
 * Attachments purchasing uploads against a job's purchase orders (Home Depot
 * order documents) live on the MaterialOrder record, not on QuoteAttachment.
 * Scope documents only read QuoteAttachment, which is why scheduling could
 * select site photos but never the PO uploads. This helper normalizes those PO
 * documents into the same shape so they can be listed and selected alongside
 * photos anywhere a job's attachments are shown.
 */

export const isImageFile = (file) =>
  !!file?.file_type?.startsWith('image/') ||
  /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(file?.file_name || '');

/**
 * Site Capture is for images captured on site by the contractor, not for the
 * photos and documents attached to the job from the Quote Builder. Those stay
 * in Project Documents & Materials.
 */
export const isSiteCapturePhoto = (attachment) =>
  !!attachment?.site_capture && isImageFile(attachment);

const guessType = (name = '') => {
  if (/\.pdf$/i.test(name)) return 'application/pdf';
  if (/\.(jpg|jpeg)$/i.test(name)) return 'image/jpeg';
  if (/\.png$/i.test(name)) return 'image/png';
  if (/\.webp$/i.test(name)) return 'image/webp';
  if (/\.heic$/i.test(name)) return 'image/heic';
  if (/\.docx$/i.test(name)) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (/\.doc$/i.test(name)) return 'application/msword';
  return '';
};

export async function fetchPoAttachments(quoteId, quoteNumber) {
  const [byQuoteId, byOrderNumber] = await Promise.all([
    quoteId ? base44.entities.MaterialOrder.filter({ quote_id: quoteId }) : Promise.resolve([]),
    quoteNumber ? base44.entities.MaterialOrder.filter({ order_number: quoteNumber }) : Promise.resolve([]),
  ]);

  const seenPo = new Set();
  const orders = [...(byQuoteId || []), ...(byOrderNumber || [])].filter((po) => {
    if (!po?.id || seenPo.has(po.id)) return false;
    seenPo.add(po.id);
    return true;
  });

  const seenFile = new Set();
  const out = [];
  for (const po of orders) {
    for (const att of po.hd_order_attachments || []) {
      if (!att?.url) continue;
      const key = `${att.url}|${att.name || ''}|${att.section || ''}`;
      if (seenFile.has(key)) continue;
      seenFile.add(key);
      const name = att.name || att.url;
      out.push({
        id: `po:${po.id}:${key}`,
        quote_id: quoteId,
        attachment_type: 'Home Depot Orders',
        hd_section: att.section,
        file_name: name,
        file_url: att.url,
        file_type: guessType(name),
        source: 'purchase_order',
        po_number: po.order_number || '',
      });
    }
  }
  return out;
}