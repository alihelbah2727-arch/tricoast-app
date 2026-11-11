import { base44 } from '@/api/base44Client';

// Opens an invoice attachment: legacy public URLs open directly, privately
// uploaded files (stored as a file uri) are opened through a short-lived
// signed URL.
export async function openInvoiceFile(fileRef) {
  if (!fileRef) return;
  if (/^https?:\/\//i.test(fileRef)) {
    window.open(fileRef, '_blank', 'noopener');
    return;
  }
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: fileRef, expires_in: 300 });
  if (signed_url) window.open(signed_url, '_blank', 'noopener');
}