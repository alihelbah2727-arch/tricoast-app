// Shared AWS S3 access for the TriCoast OS backup pipeline.
//
// The official AWS SDK's Node HTTP layer does not complete inside the function
// runtime (it hangs, then fails on the response stream), so requests are signed
// and sent with a fetch-native AWS signer instead. Credentials are read by the
// calling function and passed in here: this module never reads secrets itself and
// never returns a credential value to a caller.
import { AwsClient } from 'npm:aws4fetch@1.0.20';

export const AWS_SECRET_NAMES = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BACKUP_BUCKET'];

export function byteLength(text: string) {
  return new TextEncoder().encode(text).byteLength;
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
 * Uploads a text object, retrying transient failures (network error, 429, 5xx).
 * Returns the byte size of what was actually sent, which is what verification
 * compares against the size S3 reports back.
 */
export async function putObject(
  client: any,
  config: { bucket: string; region: string },
  key: string,
  body: string,
  contentType = 'application/json'
) {
  const url = s3Endpoint(config) + '/' + key;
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
      if (res.ok) return { ok: true, bytes: byteLength(body), etag: res.headers.get('etag') || null };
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

export interface S3ListedObject {
  key: string;
  size: number;
  etag: string;
  last_modified: string;
}

/** Lists every object under a prefix, newest listing page at a time (1000 keys per page). */
export async function listObjects(client: any, config: { bucket: string; region: string }, prefix: string) {
  const objects: S3ListedObject[] = [];
  let token = '';

  for (let page = 0; page < 20; page++) {
    const url =
      s3Endpoint(config) +
      '/?list-type=2&prefix=' +
      encodeURIComponent(prefix) +
      '&max-keys=1000' +
      (token ? '&continuation-token=' + encodeURIComponent(token) : '');
    const res = await client.fetch(url, { method: 'GET', signal: AbortSignal.timeout(30000) });
    if (!res.ok) {
      const detail = await describeFailure(res);
      return { ok: false, status: res.status, error: (detail.code ? detail.code + ': ' : '') + detail.message, objects };
    }
    const xml = await res.text();
    const blocks = xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || [];
    for (const block of blocks) {
      objects.push({
        key: xmlUnescape(xmlValue(block, 'Key')),
        size: Number(xmlValue(block, 'Size') || 0),
        etag: xmlValue(block, 'ETag').replace(/"/g, ''),
        last_modified: xmlValue(block, 'LastModified'),
      });
    }
    const truncated = xmlValue(xml, 'IsTruncated') === 'true';
    token = xmlValue(xml, 'NextContinuationToken');
    if (!truncated || !token) break;
  }

  return { ok: true, objects };
}