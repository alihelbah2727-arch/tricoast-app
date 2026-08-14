// TriCoast logo for outgoing emails.
//
// Outlook on the web blocks embedded base64/data-URI images (shows a broken
// image icon), while most other clients render them fine. The universally
// supported approach for email logos is a public HTTPS PNG the client fetches.
// We use the same Wix CDN asset the TriCoast website serves (same image id as
// the base64 signature logo) — stable, public, and a format every mail client
// supports.
export const TRICOAST_LOGO_URL =
  'https://static.wixstatic.com/media/46ea91_10e569c1e9634be4a5d6ed39ca7d6266~mv2.png';

export function getTriCoastLogoImg(style: string): string {
  return `<img src="${TRICOAST_LOGO_URL}" alt="Tri Coast Renovations" style="${style}"/>`;
}