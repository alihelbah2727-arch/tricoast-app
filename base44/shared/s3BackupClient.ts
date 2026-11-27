// Shared AWS S3 access for the TriCoast OS backup pipeline.
//
// The official AWS SDK's Node HTTP layer does not complete inside the function
// runtime (it hangs, then fails on the response stream), so requests are signed
// and sent with a fetch-native AWS signer instead. Credentials are read by the
// calling function and passed in here: this module never reads secrets itself and
// never returns a credential value to a caller.
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import SparkMD5 from 'npm:spark-md5@3.0.2';

export const AWS_SECRET_NAMES = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BACKUP_BUCKET'];

export function byteLength(text: string) {
  return new TextEncoder().encode(text).byteLength;
}

/** Base64 MD5 of a request body - S3 requires it on a lifecycle write. */
export function md5Base64(text: string) {
  const hex = SparkMD5.hash(text);
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 16; index++) bytes[index] = parseInt(hex.substr(index * 2, 2), 16);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

/**
 * Reads the AWS secrets through the supplied reader and normalizes them.
 * Stored values may have been pasted together with their labels (for example
 * "US East (Ohio) us-east-2"), so a region is matched out of its label and every
 * value is trimmed of whitespace.
 */
export function readAwsConfig(getSecret: (name: string) => string) {
  const read = (name: string) => {
    try {
      return String(getSecret(name) ?? '');
    } catch (e) {
      return '';
    }
  };

  const rawRegion = read('AWS_REGION');
  const regionMatch = rawRegion.match(/[a-z]{2}(?:-[a-z]+)+-\d/);
  const config = {
    accessKeyId: read('AWS_ACCESS_KEY_ID').trim(),
    secretAccessKey: read('AWS_SECRET_ACCESS_KEY').trim(),
    region: regionMatch ? regionMatch[0] : rawRegion.trim(),
    bucket: read('AWS_S3_BACKUP_BUCKET').trim(),
  };

  const missing = [];
  if (!config.accessKeyId) missing.push('AWS_ACCESS_KEY_ID');
  if (!config.secretAccessKey) missing.push('AWS_SECRET_ACCESS_KEY');
  if (!config.region) missing.push('AWS_REGION');
  if (!config.bucket) missing.push('AWS_S3_BACKUP_BUCKET');

  return { config, missing };
}

export function createS3Client(config: { accessKeyId: string; secretAccessKey: string; region: string }) {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: config.region,
  });
}

export function s3Endpoint(config: { bucket: string; region: string }) {
  return 'https://' + config.bucket + '.s3.' + config.region + '.amazonaws.com';
}

function xmlValue(xml: string, tag: string) {
  const match = xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
  return match ? match[1] : '';
}

function xmlUnescape(value: string) {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Encodes each segment of an object key, leaving the separators intact. */
function encodeKeyPath(key: string) {
  return String(key).split('/').map(encodeURIComponent).join('/');
}

async function describeFailure(res: Response) {
  let code = null;
  let message = res.statusText || 'Request failed';
  try {
    const text = await res.text();
    const codeMatch = text.match(/<Code>([^<]+)<\/Code>/);
    const messageMatch = text.match(/<Message>([^<]+)<\/Message>/);
    if (codeMatch) code = codeMatch[1];
    if (messageMatch) message = messageMatch[1];
    else if (text) message = text.slice(0, 300);
  } catch (e) {
    // keep the status text when the body cannot be read
  }
  return { code, message };
}

/** Confirms the bucket exists and these credentials can reach it. */
export async function headBucket(client: any, config: { bucket: string; region: string }) {
  const res = await client.fetch(s3Endpoint(config) + '/', { method: 'HEAD', signal: AbortSignal.timeout(15000) });
  if (res.ok) return { ok: true, status: res.status };
  const detail = await describeFailure(res);
  return { ok: false, status: res.status, error: (detail.code ? detail.code + ': ' : '') + detail.message };
}

/**
 * Uploads an object, retrying transient failures (network error, 429, 5xx).
 * The body may be a string or raw bytes (ArrayBuffer / Uint8Array / Blob), which is how
 * archived attachments are copied into the bucket without a base64 round trip.
 * Returns the byte size of what was actually sent, which is what verification
 * compares against the size S3 reports back.
 */
export async function putBinaryObject(
  client: any,
  config: { bucket: string; region: string },
  key: string,
  body: any,
  contentType = 'application/octet-stream'
) {
  const url = s3Endpoint(config) + '/' + key;
  const sentBytes =
    typeof body === 'string' ? byteLength(body) : Number(body?.byteLength ?? body?.size ?? 0);
  const delays = [0, 600, 1800];
  let lastError = 'Upload failed';
  let lastStatus = 0;

  for (const delayMs of delays) {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const res = await client.fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body,
        signal: AbortSignal.timeout(60000),
      });
      if (res.ok) return { ok: true, bytes: sentBytes, etag: res.headers.get('etag') || null };
      lastStatus = res.status;
      const detail = await describeFailure(res);
      lastError = (detail.code ? detail.code + ': ' : '') + detail.message;
      // A 4xx (bad key, denied permission) will not fix itself on a retry.
      if (res.status < 500 && res.status !== 429) break;
    } catch (error: any) {
      lastError = String((error && error.message) || error);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

/** Uploads a text object: the entity parts and this pipeline's own JSON documents. */
export async function putObject(
  client: any,
  config: { bucket: string; region: string },
  key: string,
  body: string,
  contentType = 'application/json'
) {
  return putBinaryObject(client, config, key, body, contentType);
}

export interface S3ListedObject {
  key: string;
  size: number;
  etag: string;
  last_modified: string;
}

/** One listing page (1000 keys by default) plus the token for the page after it. */
export async function listObjectsPage(
  client: any,
  config: { bucket: string; region: string },
  prefix: string,
  token = '',
  maxKeys = 1000
) {
  const url =
    s3Endpoint(config) +
    '/?list-type=2&prefix=' +
    encodeURIComponent(prefix) +
    '&max-keys=' +
    maxKeys +
    (token ? '&continuation-token=' + encodeURIComponent(token) : '');
  const res = await client.fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    const detail = await describeFailure(res);
    return {
      ok: false,
      status: res.status,
      error: (detail.code ? detail.code + ': ' : '') + detail.message,
      objects: [] as S3ListedObject[],
      next_token: '',
      is_truncated: false,
    };
  }

  const xml = await res.text();
  const blocks = xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || [];
  const objects = blocks.map((block) => ({
    key: xmlUnescape(xmlValue(block, 'Key')),
    size: Number(xmlValue(block, 'Size') || 0),
    etag: xmlValue(block, 'ETag').replace(/"/g, ''),
    last_modified: xmlValue(block, 'LastModified'),
  }));
  const is_truncated = xmlValue(xml, 'IsTruncated') === 'true';

  return {
    ok: true,
    objects,
    next_token: is_truncated ? xmlValue(xml, 'NextContinuationToken') : '',
    is_truncated,
  };
}

/** Lists every object under a prefix, one page at a time (up to 20 pages). */
export async function listObjects(client: any, config: { bucket: string; region: string }, prefix: string) {
  const objects: S3ListedObject[] = [];
  let token = '';

  for (let page = 0; page < 20; page++) {
    const listed = await listObjectsPage(client, config, prefix, token);
    if (!listed.ok) {
      return { ok: false, status: listed.status, error: listed.error, objects };
    }
    objects.push(...listed.objects);
    token = listed.next_token;
    if (!listed.is_truncated || !token) break;
  }

  return { ok: true, objects };
}

/**
 * Server-side copy of one object: how a monthly recovery point is built without
 * re-reading or re-uploading any data. The copy reports the ETag S3 assigned it.
 */
export async function copyObject(
  client: any,
  config: { bucket: string; region: string },
  sourceKey: string,
  targetKey: string
) {
  const target = s3Endpoint(config) + '/' + encodeKeyPath(targetKey);
  const source = '/' + config.bucket + '/' + encodeKeyPath(sourceKey);
  const delays = [0, 800];
  let lastError = 'Copy failed';
  let lastStatus = 0;

  for (const delayMs of delays) {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const res = await client.fetch(target, {
        method: 'PUT',
        headers: { 'x-amz-copy-source': source },
        signal: AbortSignal.timeout(60000),
      });
      if (res.ok) {
        const xml = await res.text();
        return { ok: true, etag: xmlValue(xml, 'ETag').replace(/"/g, '') };
      }
      lastStatus = res.status;
      const detail = await describeFailure(res);
      lastError = (detail.code ? detail.code + ': ' : '') + detail.message;
      if (res.status < 500 && res.status !== 429) break;
    } catch (error: any) {
      lastError = String((error && error.message) || error);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

/**
 * Fetches one object as text (UTF-8). Used by the recovery tester to read a backup's
 * manifest and its entity part files. The caller controls the timeout; reads are
 * read-only, so nothing in the bucket is ever modified.
 */
export async function getObjectAsString(
  client: any,
  config: { bucket: string; region: string },
  key: string
) {
  const url = s3Endpoint(config) + '/' + encodeKeyPath(key);
  const delays = [0, 600, 1800];
  let lastError = 'Read failed';
  let lastStatus = 0;
  for (const delayMs of delays) {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const res = await client.fetch(url, { method: 'GET', signal: AbortSignal.timeout(60000) });
      if (res.ok) {
        const text = await res.text();
        return { ok: true, text, bytes: byteLength(text), etag: res.headers.get('etag') || null };
      }
      lastStatus = res.status;
      const detail = await describeFailure(res);
      lastError = (detail.code ? detail.code + ': ' : '') + detail.message;
      if (res.status < 500 && res.status !== 429) break;
    } catch (error: any) {
      lastError = String((error && error.message) || error);
    }
  }
  return { ok: false, status: lastStatus, error: lastError };
}

/** Reads the bucket's lifecycle configuration. A bucket without one answers 404. */
export async function getBucketLifecycle(client: any, config: { bucket: string; region: string }) {
  const res = await client.fetch(s3Endpoint(config) + '/?lifecycle', {
    method: 'GET',
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) return { ok: true, exists: false, xml: '' };
  if (!res.ok) {
    const detail = await describeFailure(res);
    return { ok: false, status: res.status, error: (detail.code ? detail.code + ': ' : '') + detail.message, xml: '' };
  }
  return { ok: true, exists: true, xml: await res.text() };
}

/** Writes the bucket's lifecycle configuration from the supplied <Rule> blocks. */
export async function putBucketLifecycle(
  client: any,
  config: { bucket: string; region: string },
  rulesXml: string
) {
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<LifecycleConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
    rulesXml +
    '</LifecycleConfiguration>';
  const res = await client.fetch(s3Endpoint(config) + '/?lifecycle', {
    method: 'PUT',
    // S3 requires Content-MD5 on a lifecycle write; it is part of the signed request.
    headers: { 'Content-Type': 'application/xml', 'Content-MD5': md5Base64(body) },
    body,
    signal: AbortSignal.timeout(30000),
  });
  if (res.ok) return { ok: true, bytes: byteLength(body) };
  const detail = await describeFailure(res);
  return { ok: false, status: res.status, error: (detail.code ? detail.code + ': ' : '') + detail.message };
}