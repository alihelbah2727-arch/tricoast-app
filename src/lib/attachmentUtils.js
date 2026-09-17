// Documentation completeness helper.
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