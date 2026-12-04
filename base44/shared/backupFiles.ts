// Attachment archiving for the TriCoast OS backup pipeline.
//
// The entity export stores records only. A record points at an uploaded file - a
// private file_uri such as "mp/private/<app>/<hash>_name.pdf", or a public URL under
// ".../files/mp/public/..." - but the bytes live in the platform's file storage, not
// in the record. This module finds those references inside exported records and names
// the S3 keys the archive writes, so a restore can bring the attachments back with the
// records that point at them instead of leaving dangling links.

export interface FileRef {
  kind: 'private' | 'public';
  ref: string;
  name: string;
}

/** Per-file ceiling: a single attachment larger than this is listed, not copied. */
export const MAX_ARCHIVED_FILE_BYTES = 80 * 1024 * 1024;

/** Files copied per batch inside one slice. */
export const FILE_BATCH_SIZE = 12;

const PRIVATE_PREFIX = 'mp/private/';
const PUBLIC_MARKER = '/files/mp/public/';

/** private = stored privately (needs a signed link to read), public = world-readable URL. */
export function classifyFileRef(value: string): 'private' | 'public' | '' {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.startsWith(PRIVATE_PREFIX)) return 'private';
  if (/^https?:\/\//i.test(text) && text.includes(PUBLIC_MARKER)) return 'public';
  return '';
}

/** The original filename inside a stored reference ("<hash>_Invoice.pdf" -> "Invoice.pdf"). */
export function fileRefName(ref: string) {
  const clean = String(ref || '').split('?')[0].split('#')[0];
  const segment = clean.split('/').filter(Boolean).pop() || 'file';
  return segment.replace(/^[0-9a-f]{6,}_/i, '') || 'file';
}

/**
 * Walks one exported record and collects every file reference it holds, including
 * references nested in arrays and sub-objects (attachments, installer documents,
 * badge scans, screenshots). Duplicates are collapsed by reference.
 */
export function collectFileRefs(value: unknown, out: Map<string, FileRef>) {
  if (typeof value === 'string') {
    const kind = classifyFileRef(value);
    const ref = value.trim();
    if (kind && !out.has(ref)) out.set(ref, { kind, ref, name: fileRefName(ref) });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectFileRefs(item, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      collectFileRefs((value as Record<string, unknown>)[key], out);
    }
  }
}

export function refsPrefixFor(prefix: string) {
  return prefix + 'files/refs/';
}

export function refsKeyFor(prefix: string, entityName: string, partNumber: number) {
  return refsPrefixFor(prefix) + entityName + '/part-' + String(partNumber).padStart(4, '0') + '.json';
}

export function filesQueueKey(prefix: string) {
  return prefix + 'files/queue.json';
}

export function filesIndexKey(prefix: string) {
  return prefix + 'files/index.json';
}

function safeName(name: string) {
  const cleaned = String(name || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120);
  return cleaned || 'file';
}

/** Where an archived attachment is written: files/objects/<position>_<name>. */
export function archivedFileKey(prefix: string, position: number, name: string) {
  return prefix + 'files/objects/' + String(position + 1).padStart(6, '0') + '_' + safeName(name);
}

export interface FileArchiveState {
  status: 'pending' | 'archiving' | 'complete' | 'failed';
  refs_found: number;
  archived: number;
  /** Of the archived files, how many an earlier run already held and were copied bucket-side. */
  reused: number;
  bytes: number;
  failed: number;
  queue_key: string;
  index_key: string;
  last_error: string;
}

export function normalizeArchiveState(state: any): FileArchiveState {
  const source = state && typeof state === 'object' ? state : {};
  const status = ['pending', 'archiving', 'complete', 'failed'].includes(source.status)
    ? source.status
    : 'pending';
  return {
    status,
    refs_found: Number(source.refs_found || 0),
    archived: Number(source.archived || 0),
    reused: Number(source.reused || 0),
    bytes: Number(source.bytes || 0),
    failed: Number(source.failed || 0),
    queue_key: String(source.queue_key || ''),
    index_key: String(source.index_key || ''),
    last_error: String(source.last_error || ''),
  };
}