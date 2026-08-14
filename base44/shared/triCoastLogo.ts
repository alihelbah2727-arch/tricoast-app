// Inline TriCoast logo for outgoing emails. The previously-hosted PNG on
// media.base44.com stopped rendering, so we pull the same inline base64 logo
// already embedded in the signature-editor HTML (guaranteed to render in any
// email client, with zero external image requests) and cache it briefly.
const SOURCE_HTML_URL =
  'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/e54a0278e_anthony-bruni-signature-editor1.html';

let cachedSrc: string | null = null;
let cachedAt = 0;
const TTL = 1000 * 60 * 60; // 1h

async function resolveLogoSrc(): Promise<string> {
  const now = Date.now();
  if (cachedSrc && now - cachedAt < TTL) return cachedSrc;
  try {
    const res = await fetch(SOURCE_HTML_URL);
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/tri:\s*"(data:image\/png;base64,[^"]+)"/);
      if (m && m[1]) {
        cachedSrc = m[1];
        cachedAt = now;
        return cachedSrc;
      }
    }
  } catch {
    // ignore — fall through
  }
  return '';
}

export async function getTriCoastLogoImg(style: string): Promise<string> {
  const src = await resolveLogoSrc();
  return `<img src="${src}" alt="Tri Coast Renovations" style="${style}"/>`;
}