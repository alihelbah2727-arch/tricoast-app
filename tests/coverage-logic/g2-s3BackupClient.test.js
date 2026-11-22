/**
 * Coverage: base44/shared/s3BackupClient.ts (AWS S3 access for the nightly backup).
 * Findings touched: D24 (backups; no Object Lock / versioning set by the app — confirmed:
 * the client only ever writes lifecycle rules, never versioning or object-lock config).
 *
 * Plain English: these tests drive the S3 helper with a fake S3 that answers the way real
 * S3 does (XML bodies, 404 for "no lifecycle", 5xx for transient faults). They check that
 * pasted-in region labels are cleaned up, that transient failures are retried and
 * permanent ones are not, that listings are paged and XML-unescaped, and that every
 * failure carries S3's own error code. Nothing here talks to AWS.
 * CURRENT BEHAVIOUR (cosmetic): real S3 listings send ETags as &quot;...&quot;; listObjectsPage
 * only strips literal quotes, so listed ETags keep the "&quot;" text (no caller compares them
 * today). putObject also leaves the key un-encoded while copy/get encode it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AWS_SECRET_NAMES,
  byteLength,
  md5Base64,
  readAwsConfig,
  createS3Client,
  s3Endpoint,
  headBucket,
  putObject,
  listObjectsPage,
  listObjects,
  copyObject,
  getObjectAsString,
  getBucketLifecycle,
  putBucketLifecycle,
} from '../../base44/shared/s3BackupClient.ts';

const config = { bucket: 'test-bucket', region: 'ca-central-1' };
const xmlError = (code, message) => `<?xml version="1.0"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`;

/** A fake signed client: each call takes the next scripted response (or throws). */
function scriptedClient(script) {
  const calls = [];
  return {
    calls,
    async fetch(url, init = {}) {
      calls.push({ url, ...init });
      const next = script.length > 1 ? script.shift() : script[0];
      const step = typeof next === 'function' ? next(url, init) : next;
      if (step instanceof Error) throw step;
      return step;
    },
  };
}
const res = (status, body = '', headers = {}) => new Response(status === 204 ? null : body, { status, headers });

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });
async function settle(promise) { await vi.runAllTimersAsync(); return promise; }

describe('config and helpers', () => {
  it('names exactly the four AWS secrets', () => {
    expect(AWS_SECRET_NAMES).toEqual(['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BACKUP_BUCKET']);
  });

  it('byteLength counts UTF-8 bytes, not characters (é = 2 bytes, emoji = 4)', () => {
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('café')).toBe(5);
    expect(byteLength('😀')).toBe(4);
    expect(byteLength('')).toBe(0);
  });

  it('md5Base64 matches the RFC 1321 test vectors in base64', () => {
    expect(md5Base64('')).toBe('1B2M2Y8AsgTpgAmY7PhCfg=='); // d41d8cd98f00b204e9800998ecf8427e
    expect(md5Base64('abc')).toBe('kAFQmDzST7DWlj99KOF/cg=='); // 900150983cd24fb0d6963f7d28e17f72
  });

  it('readAwsConfig trims values and extracts a region from a pasted console label', () => {
    const secrets = {
      AWS_ACCESS_KEY_ID: '  AKIAEXAMPLE  ',
      AWS_SECRET_ACCESS_KEY: 'secret\n',
      AWS_REGION: 'US East (Ohio) us-east-2',
      AWS_S3_BACKUP_BUCKET: ' tricoast-backups ',
    };
    const { config: c, missing } = readAwsConfig((n) => secrets[n]);
    expect(c).toEqual({ accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'secret', region: 'us-east-2', bucket: 'tricoast-backups' });
    expect(missing).toEqual([]);
  });

  it('readAwsConfig handles multi-part regions and falls back to the trimmed raw value', () => {
    expect(readAwsConfig((n) => (n === 'AWS_REGION' ? 'ca-central-1' : 'x')).config.region).toBe('ca-central-1');
    expect(readAwsConfig((n) => (n === 'AWS_REGION' ? 'us-gov-west-1' : 'x')).config.region).toBe('us-gov-west-1');
    expect(readAwsConfig((n) => (n === 'AWS_REGION' ? '  Canada  ' : 'x')).config.region).toBe('Canada');
  });

  it('readAwsConfig lists every missing secret; a throwing or null reader counts as missing', () => {
    const { missing } = readAwsConfig((n) => {
      if (n === 'AWS_ACCESS_KEY_ID') throw new Error('no secret');
      if (n === 'AWS_SECRET_ACCESS_KEY') return null;
      if (n === 'AWS_REGION') return '   ';
      return '';
    });
    expect(missing).toEqual(['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BACKUP_BUCKET']);
  });

  it('s3Endpoint is the virtual-hosted bucket URL', () => {
    expect(s3Endpoint(config)).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com');
  });

  it('createS3Client builds an s3-service signer with the given credentials', () => {
    const client = createS3Client({ accessKeyId: 'AK', secretAccessKey: 'SK', region: 'ca-central-1' });
    expect(client.config).toEqual({ accessKeyId: 'AK', secretAccessKey: 'SK', service: 's3', region: 'ca-central-1' });
  });
});

describe('headBucket', () => {
  it('ok on 200', async () => {
    const client = scriptedClient([res(200)]);
    expect(await headBucket(client, config)).toEqual({ ok: true, status: 200 });
    expect(client.calls[0]).toMatchObject({ url: 'https://test-bucket.s3.ca-central-1.amazonaws.com/', method: 'HEAD' });
  });

  it('reports S3 code and message on a refusal', async () => {
    const client = scriptedClient([res(403, xmlError('AccessDenied', 'Access Denied'))]);
    expect(await headBucket(client, config)).toEqual({ ok: false, status: 403, error: 'AccessDenied: Access Denied' });
  });

  it('a body without XML is reported verbatim (first 300 chars); an empty body keeps the status text', async () => {
    const long = 'x'.repeat(400);
    expect((await headBucket(scriptedClient([res(500, long)]), config)).error).toBe('x'.repeat(300));
    const empty = new Response(null, { status: 404, statusText: 'Not Found' });
    expect(await headBucket(scriptedClient([empty]), config)).toEqual({ ok: false, status: 404, error: 'Not Found' });
  });
});

describe('putObject', () => {
  it('returns the UTF-8 byte size sent and the ETag', async () => {
    const client = scriptedClient([res(200, '', { etag: '"abc123"' })]);
    const out = await putObject(client, config, 'backups/daily/2026-11-21/run-1/manifest.json', '{"n":"é"}');
    expect(out).toEqual({ ok: true, bytes: 10, etag: '"abc123"' });
    expect(client.calls[0]).toMatchObject({
      method: 'PUT',
      url: 'https://test-bucket.s3.ca-central-1.amazonaws.com/backups/daily/2026-11-21/run-1/manifest.json',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('retries 500 and 429 and succeeds on the third attempt (3 calls)', async () => {
    const client = scriptedClient([res(500, xmlError('InternalError', 'oops')), res(429, 'slow down'), res(200)]);
    const out = await settle(putObject(client, config, 'k', 'body', 'text/plain'));
    expect(out).toEqual({ ok: true, bytes: 4, etag: null });
    expect(client.calls).toHaveLength(3);
    expect(client.calls[2].headers).toEqual({ 'Content-Type': 'text/plain' });
  });

  it('a 4xx is not retried', async () => {
    const client = scriptedClient([res(403, xmlError('AccessDenied', 'denied')), res(200)]);
    expect(await settle(putObject(client, config, 'k', 'b'))).toEqual({ ok: false, status: 403, error: 'AccessDenied: denied' });
    expect(client.calls).toHaveLength(1);
  });

  it('network errors are retried three times then reported (status 0)', async () => {
    const client = scriptedClient([new Error('socket hang up')]);
    expect(await settle(putObject(client, config, 'k', 'b'))).toEqual({ ok: false, status: 0, error: 'socket hang up' });
    expect(client.calls).toHaveLength(3);
  });

  it('CURRENT BEHAVIOUR: putObject does not URL-encode the key (copy/get do) — a key with "#" is cut at the fragment', async () => {
    const client = scriptedClient([res(200)]);
    await putObject(client, config, 'backups/a b#c.json', 'x');
    expect(client.calls[0].url).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com/backups/a b#c.json');
  });
});

describe('listObjectsPage / listObjects', () => {
  const page = (keys, { truncated = false, token = '' } = {}) => res(200,
    `<ListBucketResult>${keys.map(([k, size]) => `<Contents><Key>${k}</Key><LastModified>2026-11-21T07:00:00.000Z</LastModified><ETag>&quot;e-${size}&quot;</ETag><Size>${size}</Size></Contents>`).join('')}`
    + `<IsTruncated>${truncated}</IsTruncated>${token ? `<NextContinuationToken>${token}</NextContinuationToken>` : ''}</ListBucketResult>`);

  it('parses keys (XML-unescaped), sizes and last-modified; builds the query string', async () => {
    const client = scriptedClient([page([['backups/a&amp;b.json', 12], ['backups/c.json', 0]])]);
    const out = await listObjectsPage(client, config, 'backups/daily/', 'tok/=', 50);
    expect(client.calls[0].url).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com/?list-type=2&prefix=backups%2Fdaily%2F&max-keys=50&continuation-token=tok%2F%3D');
    expect(out.ok).toBe(true);
    expect(out.objects).toEqual([
      { key: 'backups/a&b.json', size: 12, etag: '&quot;e-12&quot;', last_modified: '2026-11-21T07:00:00.000Z' },
      { key: 'backups/c.json', size: 0, etag: '&quot;e-0&quot;', last_modified: '2026-11-21T07:00:00.000Z' },
    ]);
    expect(out).toMatchObject({ is_truncated: false, next_token: '' });
  });

  it('ETags with literal quotes are stripped', async () => {
    const client = scriptedClient([res(200, '<Contents><Key>k</Key><ETag>"abc"</ETag><Size>3</Size></Contents><IsTruncated>false</IsTruncated>')]);
    expect((await listObjectsPage(client, config, '')).objects[0]).toEqual({ key: 'k', size: 3, etag: 'abc', last_modified: '' });
  });

  it('reports a failed page with an empty object list', async () => {
    const client = scriptedClient([res(403, xmlError('AccessDenied', 'no list'))]);
    expect(await listObjectsPage(client, config, 'p')).toEqual({
      ok: false, status: 403, error: 'AccessDenied: no list', objects: [], next_token: '', is_truncated: false,
    });
  });

  it('listObjects follows continuation tokens across pages', async () => {
    const client = scriptedClient([
      page([['a', 1], ['b', 2]], { truncated: true, token: 'T2' }),
      page([['c', 3]], { truncated: false }),
    ]);
    const out = await listObjects(client, config, 'backups/');
    expect(out.ok).toBe(true);
    expect(out.objects.map((o) => o.key)).toEqual(['a', 'b', 'c']);
    expect(client.calls[1].url).toContain('continuation-token=T2');
  });

  it('listObjects stops at a truncated page with no token, and at 20 pages', async () => {
    const noToken = scriptedClient([page([['a', 1]], { truncated: true })]);
    expect((await listObjects(noToken, config, '')).objects).toHaveLength(1);
    const endless = scriptedClient([() => page([['k', 1]], { truncated: true, token: 'again' })]);
    const out = await listObjects(endless, config, '');
    expect(endless.calls).toHaveLength(20);
    expect(out.objects).toHaveLength(20);
  });

  it('listObjects returns what it had when a later page fails', async () => {
    const client = scriptedClient([page([['a', 1]], { truncated: true, token: 'T' }), res(500, xmlError('SlowDown', 'Reduce rate'))]);
    expect(await listObjects(client, config, '')).toEqual({
      ok: false, status: 500, error: 'SlowDown: Reduce rate', objects: [expect.objectContaining({ key: 'a' })],
    });
  });
});

describe('copyObject', () => {
  it('server-side copy encodes each key segment and returns the new ETag', async () => {
    const client = scriptedClient([res(200, '<CopyObjectResult><ETag>"new-etag"</ETag></CopyObjectResult>')]);
    const out = await copyObject(client, config, 'backups/daily/2026-11-01/run 1/manifest.json', 'backups/monthly/2026-11/run 1/manifest.json');
    expect(out).toEqual({ ok: true, etag: 'new-etag' });
    expect(client.calls[0].url).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com/backups/monthly/2026-11/run%201/manifest.json');
    expect(client.calls[0].headers).toEqual({ 'x-amz-copy-source': '/test-bucket/backups/daily/2026-11-01/run%201/manifest.json' });
  });

  it('retries once on 503, not on 404', async () => {
    const flaky = scriptedClient([res(503, xmlError('ServiceUnavailable', 'busy')), res(200, '<ETag>x</ETag>')]);
    expect(await settle(copyObject(flaky, config, 'a', 'b'))).toEqual({ ok: true, etag: 'x' });
    expect(flaky.calls).toHaveLength(2);
    const missing = scriptedClient([res(404, xmlError('NoSuchKey', 'gone'))]);
    expect(await settle(copyObject(missing, config, 'a', 'b'))).toEqual({ ok: false, status: 404, error: 'NoSuchKey: gone' });
    expect(missing.calls).toHaveLength(1);
  });

  it('two network errors give up with the last message', async () => {
    const client = scriptedClient([new Error('ECONNRESET')]);
    expect(await settle(copyObject(client, config, 'a', 'b'))).toEqual({ ok: false, status: 0, error: 'ECONNRESET' });
    expect(client.calls).toHaveLength(2);
  });
});

describe('getObjectAsString', () => {
  it('reads text, byte size and ETag', async () => {
    const client = scriptedClient([res(200, '{"a":"é"}', { etag: '"e1"' })]);
    expect(await getObjectAsString(client, config, 'x/y z.json')).toEqual({ ok: true, text: '{"a":"é"}', bytes: 10, etag: '"e1"' });
    expect(client.calls[0].url).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com/x/y%20z.json');
  });

  it('retries 5xx up to 3 times and reports the last failure', async () => {
    const client = scriptedClient([() => res(500, xmlError('InternalError', 'boom'))]);
    expect(await settle(getObjectAsString(client, config, 'k'))).toEqual({ ok: false, status: 500, error: 'InternalError: boom' });
    expect(client.calls).toHaveLength(3);
  });

  it('a 404 is final; a thrown error after it keeps the last status', async () => {
    const client = scriptedClient([res(404, xmlError('NoSuchKey', 'missing'))]);
    expect(await settle(getObjectAsString(client, config, 'k'))).toEqual({ ok: false, status: 404, error: 'NoSuchKey: missing' });
    const mixed = scriptedClient([res(502, 'bad gateway'), new Error('timeout'), new Error('timeout2')]);
    expect(await settle(getObjectAsString(mixed, config, 'k'))).toEqual({ ok: false, status: 502, error: 'timeout2' });
  });
});

describe('bucket lifecycle', () => {
  it('a 404 means "no lifecycle yet" (ok, exists false)', async () => {
    expect(await getBucketLifecycle(scriptedClient([res(404, xmlError('NoSuchLifecycleConfiguration', 'none'))]), config))
      .toEqual({ ok: true, exists: false, xml: '' });
  });

  it('returns the stored XML, or the S3 error', async () => {
    expect(await getBucketLifecycle(scriptedClient([res(200, '<LifecycleConfiguration/>')]), config))
      .toEqual({ ok: true, exists: true, xml: '<LifecycleConfiguration/>' });
    expect(await getBucketLifecycle(scriptedClient([res(403, xmlError('AccessDenied', 'no'))]), config))
      .toEqual({ ok: false, status: 403, error: 'AccessDenied: no', xml: '' });
  });

  it('putBucketLifecycle wraps the rules, signs Content-MD5 of the exact body, and reports bytes', async () => {
    const client = scriptedClient([res(200)]);
    const rules = '<Rule><ID>r</ID></Rule>';
    const out = await putBucketLifecycle(client, config, rules);
    const body = '<?xml version="1.0" encoding="UTF-8"?><LifecycleConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Rule><ID>r</ID></Rule></LifecycleConfiguration>';
    expect(client.calls[0].body).toBe(body);
    expect(client.calls[0].url).toBe('https://test-bucket.s3.ca-central-1.amazonaws.com/?lifecycle');
    expect(client.calls[0].headers).toEqual({ 'Content-Type': 'application/xml', 'Content-MD5': md5Base64(body) });
    expect(out).toEqual({ ok: true, bytes: byteLength(body) });
  });

  it('putBucketLifecycle reports a refusal', async () => {
    expect(await putBucketLifecycle(scriptedClient([res(400, xmlError('MalformedXML', 'bad'))]), config, ''))
      .toEqual({ ok: false, status: 400, error: 'MalformedXML: bad' });
  });

  it('D24 confirmed: the module has no versioning or object-lock call — only lifecycle writes', async () => {
    const mod = await import('../../base44/shared/s3BackupClient.ts');
    const names = Object.keys(mod);
    expect(names.some((n) => /version|lock|retention/i.test(n))).toBe(false);
  });
});

describe('through the real AwsClient shape (aws4fetch stub -> global fetch)', () => {
  it('createS3Client + headBucket go through fetch with the signed marker header', async () => {
    const seen = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => { seen.push({ url, headers: new Headers(init.headers) }); return res(200); };
    try {
      const client = createS3Client({ accessKeyId: 'AK', secretAccessKey: 'SK', region: 'ca-central-1' });
      expect((await headBucket(client, config)).ok).toBe(true);
      expect(seen[0].headers.get('x-fake-aws-signed')).toBe('true');
    } finally {
      globalThis.fetch = original;
    }
  });
});
