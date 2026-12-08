// AFS change-order service rows.
//
// A change line's customer-facing wording is its description; the line_item_name
// only carries the internal change label ("Added service — X", "Removed service
// — X") and is used as the fallback when no description was entered. Saves used
// to write that same internal label into the description, so every change order
// printed the label instead of the service wording on the contract.
//
// New saves store the configured description. This module recovers the wording
// for rows written before that, from the parent contract's own service line and
// then the service catalog, and is shared by the backfill function and its tests.

export const AFS_SERVICE_PREFIXES = ['Added service — ', 'Service adjustment — ', 'Removed service — '];

export const normAfsText = (value: any) =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// The service's own name, with the internal change label removed.
export const afsServiceBaseName = (line: any) => {
  const name = String(line?.line_item_name || '').trim();
  for (const prefix of AFS_SERVICE_PREFIXES) {
    if (name.startsWith(prefix)) return name.slice(prefix.length).trim();
  }
  return name;
};

// True when the row's description carries no wording of its own — it is empty
// or repeats the internal change label instead of the service description.
export const isLegacyAfsServiceWording = (line: any) => {
  const description = String(line?.description || '').trim();
  if (!description) return true;
  const name = String(line?.line_item_name || '').trim();
  if (normAfsText(description) === normAfsText(name)) return true;
  const base = afsServiceBaseName(line);
  if (base && normAfsText(description) === normAfsText(base)) return true;
  return AFS_SERVICE_PREFIXES.some((prefix) => description.startsWith(prefix));
};

const isServiceAdjustmentRow = (line: any) =>
  line?.category === 'AFS Service Adjustment' || line?.service_type === 'AFS Service Adjustment';

// The wording the parent contract holds for that service, which is what the
// AFS configurator shows (and saves) for the line.
const parentServiceDescription = (baseName: string, parentLines: any[]) => {
  const key = normAfsText(baseName);
  const match = (parentLines || []).find((line) =>
    line
    && !isServiceAdjustmentRow(line)
    && normAfsText(line.line_item_name) === key
  );
  if (!match) return '';
  return String(match.description || '').trim() || String(match.scope_description || '').trim();
};

// The catalog entry the service was picked from, preferring the job's own
// region and renovation type so the same service name in another region does
// not supply the wording.
const catalogServiceDescription = (baseName: string, catalog: any[], renovationType = '', region = '') => {
  const key = normAfsText(baseName);
  const candidates = (catalog || []).filter((entry) =>
    entry && normAfsText(entry.line_item) === key && String(entry.description || '').trim()
  );
  if (candidates.length === 0) return '';
  const reno = normAfsText(renovationType);
  const reg = normAfsText(region);
  const exact = candidates.find((c) => normAfsText(c.renovation_type) === reno && normAfsText(c.region) === reg);
  const sameReno = candidates.find((c) => normAfsText(c.renovation_type) === reno);
  const sameRegion = candidates.find((c) => normAfsText(c.region) === reg);
  const chosen = exact || sameReno || sameRegion || candidates[0];
  return String(chosen.description || '').trim();
};

// Added services came from the catalog, so the catalog holds their wording;
// removed/adjusted services came from the parent contract. Each falls back to
// the other source when the first has nothing.
export const resolveAfsServiceDescription = ({ line, parentLines = [], catalog = [], renovationType = '', region = '' }: any) => {
  const baseName = afsServiceBaseName(line);
  if (!baseName) return '';
  const fromParent = parentServiceDescription(baseName, parentLines);
  const fromCatalog = catalogServiceDescription(baseName, catalog, renovationType, region);
  const isAdded = String(line?.line_item_name || '').startsWith('Added service — ');
  return isAdded ? (fromCatalog || fromParent) : (fromParent || fromCatalog);
};

// The description updates an AFS change order's service rows need. Only rows
// that carry the internal label are touched, and only when a wording was found
// that actually differs — a row whose wording cannot be recovered keeps the
// line-item name fallback the contract already prints.
export const planAfsServiceWordingFixes = ({
  lines = [],
  parentLinesByQuoteId = {},
  catalogByName = {},
  contextByQuoteId = {},
}: any) => {
  const fixes: any[] = [];
  for (const line of lines || []) {
    if (!line || line.is_custom || !isServiceAdjustmentRow(line)) continue;
    if (!isLegacyAfsServiceWording(line)) continue;
    const baseName = afsServiceBaseName(line);
    const context = contextByQuoteId[line.quote_id] || {};
    const description = resolveAfsServiceDescription({
      line,
      parentLines: parentLinesByQuoteId[line.quote_id] || [],
      catalog: catalogByName[normAfsText(baseName)] || [],
      renovationType: context.renovationType || '',
      region: context.region || '',
    });
    if (!description || normAfsText(description) === normAfsText(line.description)) continue;
    fixes.push({
      id: line.id,
      quote_id: line.quote_id,
      line_item_name: line.line_item_name || '',
      from: line.description || '',
      to: description,
    });
  }
  return fixes;
};