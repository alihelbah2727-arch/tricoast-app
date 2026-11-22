// Shared helpers for backend functions that generate a PDF (via DocRaptor)
// and send email via Resend. Keeps PDF/escape/base64 logic in one place so
// individual send-* functions stay thin.

export function escapeHtml(str: string): string {
  return (str || '').replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function htmlToPdfBase64(htmlContent: string): Promise<string> {
  const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');
  const res = await fetch('https://docraptor.com/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_credentials: DOCRAPTOR_API_KEY,
      doc: {
        document_content: htmlContent,
        type: 'pdf',
        test: false,
        prince_options: { media: 'print' },
      },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`DocRaptor error: ${err}`);
  }
  const buffer = await res.arrayBuffer();
  return toBase64(new Uint8Array(buffer));
}

// Fetches a remote file and returns its bytes as a base64 string (for Resend attachments).
export async function fetchFileAsBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    return toBase64(new Uint8Array(buffer));
  } catch {
    return null;
  }
}