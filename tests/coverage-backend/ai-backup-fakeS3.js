// In-memory S3 bucket for the backup tests (ai-backup-backups.test.js). It answers the
// requests base44/shared/s3BackupClient.ts sends through fetch (the aws4fetch stub signs
// nothing and forwards to the harness network guard): HeadBucket, ListObjectsV2 with
// paging, PutObject, CopyObject (x-amz-copy-source), GetObject and Get/PutBucketLifecycle.
// Not a test file itself (no .test suffix).

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const bytes = (s) => new TextEncoder().encode(s).byteLength;

export const S3_SECRETS = {
  AWS_ACCESS_KEY_ID: 'AKIA-TEST',
  AWS_SECRET_ACCESS_KEY: 'secret-test',
  AWS_REGION: 'Canada (Central) ca-central-1',
  AWS_S3_BACKUP_BUCKET: 'tc-backups-test',
};
export const S3_HOST = 'https://tc-backups-test.s3.ca-central-1.amazonaws.com';

/**
 * @param env  createFakeBase44 env
 * @returns {{ objects: Map<string,string>, lifecycle: string|null, faults: Function[], put: Function, keys: Function }}
 *   faults: push (req, parsed) => spec|undefined to inject failures ({status, body}).
 */
export function installFakeS3(env, { pageSize = 1000 } = {}) {
  const s3 = { objects: new Map(), lifecycle: null, faults: [], pageSize };
  s3.put = (key, text) => s3.objects.set(key, typeof text === 'string' ? text : JSON.stringify(text));
  s3.keys = (prefix = '') => [...s3.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
  s3.json = (key) => JSON.parse(s3.objects.get(key));

  env.onFetch((req) => req.url.startsWith(S3_HOST), (req) => {
    const url = new URL(req.url);
    const key = url.pathname.slice(1).split('/').map(decodeURIComponent).join('/');
    const parsed = { key, url };
    for (const f of s3.faults) {
      const spec = f(req, parsed);
      if (spec) return spec;
    }
    const xml = (body, status = 200) => ({ status, body, headers: { 'content-type': 'application/xml' } });
    if (req.method === 'HEAD') return { status: 200, body: '' };
    if (url.search === '?lifecycle') {
      if (req.method === 'GET') return s3.lifecycle === null ? xml('<Error><Code>NoSuchLifecycleConfiguration</Code></Error>', 404) : xml(s3.lifecycle);
      if (req.method === 'PUT') { s3.lifecycle = req.body; return xml(''); }
    }
    if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = url.searchParams.get('prefix') || '';
      const max = Math.min(Number(url.searchParams.get('max-keys') || 1000), s3.pageSize);
      const start = Number(url.searchParams.get('continuation-token') || 0);
      const all = s3.keys(prefix);
      const page = all.slice(start, start + max);
      const truncated = start + max < all.length;
      const contents = page.map((k) => `<Contents><Key>${esc(k)}</Key><Size>${bytes(s3.objects.get(k))}</Size><ETag>"etag-${esc(k)}"</ETag><LastModified>2026-11-17T08:00:00.000Z</LastModified></Contents>`).join('');
      return xml(`<ListBucketResult><IsTruncated>${truncated}</IsTruncated>${truncated ? `<NextContinuationToken>${start + max}</NextContinuationToken>` : ''}${contents}</ListBucketResult>`);
    }
    if (req.method === 'PUT' && req.headers['x-amz-copy-source']) {
      const src = req.headers['x-amz-copy-source'].split('/').slice(2).map(decodeURIComponent).join('/');
      if (!s3.objects.has(src)) return xml('<Error><Code>NoSuchKey</Code><Message>missing source</Message></Error>', 404);
      s3.objects.set(key, s3.objects.get(src));
      return xml(`<CopyObjectResult><ETag>"copy-${esc(key)}"</ETag></CopyObjectResult>`);
    }
    if (req.method === 'PUT') { s3.objects.set(key, req.body ?? ''); return { status: 200, body: '', headers: { etag: '"e"' } }; }
    if (req.method === 'GET') {
      if (!s3.objects.has(key)) return xml('<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>', 404);
      return { status: 200, body: s3.objects.get(key) };
    }
    return xml('<Error><Code>NotImplemented</Code></Error>', 501);
  });
  return s3;
}

/** Make the pipelines' pacing sleeps (1 s per page, 4 s+ retry waits) instant; returns an undo. */
export function fastSleeps() {
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => real(fn, ms >= 250 ? 0 : ms, ...args);
  return () => { globalThis.setTimeout = real; };
}
