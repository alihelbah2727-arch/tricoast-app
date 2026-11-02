import { base44 } from '@/api/base44Client';

// A quote version snapshot (quote fields + every service line + every material
// line) is far bigger than a single entity field may hold — the platform caps a
// field at roughly 20,000 characters and rejects the whole record when it is
// exceeded, which is why "Save Version" failed on any quote with a normal
// number of line items. The snapshot is therefore written to a private file and
// the version record keeps only that file's URI (plus the details the history
// list shows). Versions saved before this used inline JSON fields, so reading a
// snapshot supports both shapes.

const parseJson = (raw, fallback) => {
  try {
    return JSON.parse(raw ?? (Array.isArray(fallback) ? '[]' : '{}')) || fallback;
  } catch {
    return fallback;
  }
};

const unwrap = (res) => res?.data ?? res ?? {};

/** Store a full quote snapshot privately and return its storage URI. */
export async function uploadQuoteVersionSnapshot({ quote, services, materials }) {
  const body = JSON.stringify({
    quote: quote || {},
    services: services || [],
    materials: materials || [],
  });
  const file = new File([body], `quote-version-${Date.now()}.json`, { type: 'application/json' });
  const stored = unwrap(await base44.integrations.Core.UploadPrivateFile({ file }));
  const uri = stored.file_uri;
  if (!uri) throw new Error('The snapshot could not be stored — please try again.');
  return uri;
}

/** Load a saved version's snapshot, whether it lives in a file or inline. */
export async function loadQuoteVersionSnapshot(version) {
  if (version?.payload_uri) {
    const signed = unwrap(
      await base44.integrations.Core.CreateFileSignedUrl({ file_uri: version.payload_uri, expires_in: 900 })
    );
    if (!signed.signed_url) throw new Error('The saved snapshot could not be opened.');
    const response = await fetch(signed.signed_url);
    if (!response.ok) throw new Error('The saved snapshot could not be opened.');
    const payload = parseJson(await response.text(), {});
    return {
      quoteSnapshot: payload.quote || {},
      servicesSnapshot: payload.services || [],
      materialsSnapshot: payload.materials || [],
    };
  }

  return {
    quoteSnapshot: parseJson(version?.quote_snapshot, {}),
    servicesSnapshot: parseJson(version?.services_snapshot, []),
    materialsSnapshot: parseJson(version?.materials_snapshot, []),
  };
}