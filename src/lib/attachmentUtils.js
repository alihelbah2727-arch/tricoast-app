// Documentation completeness helper (shared by Quote Builder, Quotes Dashboard,
// Quote Preview and the contract send gate).
// A quote counts as having visual documentation when it has an attachment
// explicitly labeled "Drawing" or "Photo", OR any image file (by MIME type or
// file extension) — because the "Material" category historically fell back to
// "Other" (not a valid enum value), mislabeling real site photos.
const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?|avif|svg)$/i;

export function isDrawingOrPhoto(a) {
  if (!a) return false;
  if (a.attachment_type === 'Drawing' || a.attachment_type === 'Photo') return true;
  if (a.file_type && typeof a.file_type === 'string' && a.file_type.startsWith('image/')) return true;
  if (a.file_name && IMAGE_EXTENSIONS.test(a.file_name)) return true;
  return false;
}

export function hasDrawingOrPhoto(attachments = []) {
  return Array.isArray(attachments) && attachments.some(isDrawingOrPhoto);
}

// Sale gate: a quote cannot be marked Sold until at least one picture or
// drawing is attached. Add-on/child quotes (AFS, regular, credit-back) never
// carry their own pictures, so they are exempt.
export const SOLD_REQUIRES_IMAGE_MESSAGE =
  'Add at least one picture or drawing to this quote (Drawings & Photos) before marking it as Sold.';

export function canMarkSoldWithImages(attachments = [], quote = {}) {
  if (quote?.parent_quote_id) return true;
  return hasDrawingOrPhoto(attachments);
}

// Send gate: REMOVED — a contract may be sent even when no picture or drawing
// is attached. Kept as a no-op helper so existing call sites stay valid; it now
// always permits sending (add-on quotes were already exempt).
export const CONTRACT_REQUIRES_IMAGE_MESSAGE =
  'Add at least one picture or drawing to this quote (Drawings & Photos) before sending the contract.';

export function canSendContractWithImages(_attachments = [], _quote = {}) {
  return true;
}

// A finished material line item is considered to have a SKU when it has a
// material name AND a non-empty sku string. Empty placeholder rows (no
// material name) are ignored so they don't spuriously flag the quote.
export function missingMaterialSku(materialItems = []) {
  if (!Array.isArray(materialItems)) return false;
  const named = materialItems.filter(m => m && m.material && String(m.material).trim() !== '');
  if (named.length === 0) return false;
  return named.some(m => !(m.sku && String(m.sku).trim() !== ''));
}

// Returns the list of reasons a Sold quote's documentation is incomplete
// (missing Drawing/Photo and/or a finished material line item missing a SKU).
// Empty array => documentation complete.
//
// Add-on/child quotes (AFS add-ons, regular add-ons, credit-back add-ons) are
// post-signing adjustments that don't carry their own drawings/SKUs, so they
// are exempt — pass `{ parent_quote_id }` (or any truthy `isChild`) to
// short-circuit to an empty reasons list so they never count as incomplete.
export function documentationIncompleteReason(attachments = [], materialItems = [], opts = {}) {
  if (opts.parent_quote_id || opts.isChild) return [];
  const reasons = [];
  if (!hasDrawingOrPhoto(attachments)) reasons.push('missing Drawing/Photo attachment');
  if (missingMaterialSku(materialItems)) reasons.push('material line item missing SKU');
  return reasons;
}

// Computes documentation_status + documentation_notes for a quote from its
// current status, attachments and material line items. Mirrors the rule in
// QuoteBuilder.saveQuote so every "mark Sold" entry point evaluates
// documentation the same way — keeping the "Notify on Documentation Flagged"
// workflow and the commission block consistent regardless of which surface
// (Quote Builder, Quotes Dashboard status dropdown, Quote Preview signed-
// contract upload) sold the job.
export function evaluateDocumentationStatus({ status, attachments, materials, prevNotes = '', parent_quote_id } = {}) {
  // Add-on/child quotes skip the documentation check entirely — leave
  // documentation_status untouched (never flagged, never forced complete).
  if (parent_quote_id) return { documentation_status: 'pending', documentation_notes: prevNotes || '' };
  const soldStatus = ['Sold', 'Sold Paid in Full'].includes(status);
  if (!soldStatus) return { documentation_status: 'pending', documentation_notes: prevNotes || '' };
  const reasons = documentationIncompleteReason(attachments, materials);
  if (reasons.length === 0) return { documentation_status: 'complete', documentation_notes: prevNotes || '' };
  return { documentation_status: 'flagged', documentation_notes: `Documentation incomplete: ${reasons.join('; ')}.` };
}