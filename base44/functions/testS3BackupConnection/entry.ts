import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { secrets } from 'base44:runtime';

const REQUIRED_SECRETS = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BACKUP_BUCKET'];
const TEST_PREFIX = 'backups/connection-tests/';

export default async function (req) {
  let accessKeyId = '';
  let secretAccessKey = '';

  // Guarantees no credential value can ever leave this function, even inside an AWS error message.
  const scrub = (text) => {
    let out = String(text ?? '');
    if (secretAccessKey) out = out.split(secretAccessKey).join('[redacted]');
    if (accessKeyId) out = out.split(accessKeyId).join('[redacted]');
    return out;
  };

  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ success: false, error: 'Forbidden' }, { status: 403 });

    const readSecret = (name) => {
      try {
        return secrets.get(name) || '';
      } catch (e) {
        return '';
      }
    };

    const missing = REQUIRED_SECRETS.filter((name) => !String(readSecret(name)).trim());
    if (missing.length) {
      return Response.json({
        success: false,
        error: 'Missing AWS configuration secret(s): ' + missing.join(', '),
        hint: 'Add them on the Secrets page, then run this test again.',
      }, { status: 500 });
    }

    // Stored values may have been pasted with their surrounding labels/whitespace, so normalize them:
    // a region is always a lower-case code like us-east-2, and keys never contain whitespace.
    const rawRegion = String(readSecret('AWS_REGION'));
    const regionMatch = rawRegion.match(/[a-z]{2}(?:-[a-z]+)+-\d/);
    const region = regionMatch ? regionMatch[0] : rawRegion.trim();
    const bucket = readSecret('AWS_S3_BACKUP_BUCKET').trim();
    accessKeyId = readSecret('AWS_ACCESS_KEY_ID').trim();
    secretAccessKey = readSecret('AWS_SECRET_ACCESS_KEY').trim();

    const s3 = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region });
    const endpoint = 'https://' + bucket + '.s3.' + region + '.amazonaws.com';

    const describeFailure = async (res) => {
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
      return { error_code: code, error: message };
    };

    const startedAt = Date.now();

    // 1. Verify the bucket exists and these credentials can reach it.
    const headRes = await s3.fetch(endpoint + '/', { method: 'HEAD', signal: AbortSignal.timeout(15000) });
    if (!headRes.ok) {
      const detail = await describeFailure(headRes);
      return Response.json({
        success: false,
        step: 'verify_bucket',
        bucket,
        region,
        http_status: headRes.status,
        error_code: detail.error_code,
        error: scrub(detail.error),
      }, { status: 502 });
    }

    // 2. Upload a small timestamped JSON test file.
    const testedAt = new Date().toISOString();
    const objectKey = TEST_PREFIX + 'connection-test-' + testedAt.replace(/[:.]/g, '-') + '.json';
    const body = JSON.stringify({
      test: 'tricoast-os-s3-connection-test',
      bucket,
      region,
      tested_at: testedAt,
      requested_by: user.email,
      note: 'Connection test only - contains no database data.',
    }, null, 2);

    const putRes = await s3.fetch(endpoint + '/' + objectKey, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(20000),
    });
    if (!putRes.ok) {
      const detail = await describeFailure(putRes);
      return Response.json({
        success: false,
        step: 'upload_test_file',
        bucket,
        region,
        object_key: objectKey,
        http_status: putRes.status,
        error_code: detail.error_code,
        error: scrub(detail.error),
      }, { status: 502 });
    }

    // 3. Confirm the object is really stored in the bucket by listing its exact key.
    //    A listing is used instead of a HEAD read so the test needs no object read permission.
    const listRes = await s3.fetch(endpoint + '/?list-type=2&prefix=' + encodeURIComponent(objectKey) + '&max-keys=1', { method: 'GET', signal: AbortSignal.timeout(15000) });
    if (!listRes.ok) {
      const detail = await describeFailure(listRes);
      return Response.json({
        success: false,
        step: 'confirm_upload',
        bucket,
        region,
        object_key: objectKey,
        http_status: listRes.status,
        error_code: detail.error_code,
        error: scrub(detail.error),
      }, { status: 502 });
    }

    const listing = await listRes.text();
    const sizeMatch = listing.match(/<Size>(\d+)<\/Size>/);
    const storedBytes = sizeMatch ? Number(sizeMatch[1]) : 0;
    const listedInBucket = listing.includes('<Key>' + objectKey + '</Key>');
    const confirmed = listedInBucket && storedBytes === body.length;

    return Response.json({
      success: confirmed,
      bucket,
      region,
      object_key: objectKey,
      size_bytes: storedBytes,
      listed_in_bucket: listedInBucket,
      etag: putRes.headers.get('etag') || null,
      tested_at: testedAt,
      duration_ms: Date.now() - startedAt,
      message: confirmed
        ? 'Bucket reachable and test file uploaded successfully.'
        : 'File uploaded but the stored size did not match the uploaded content.',
    });
  } catch (error) {
    const name = error && error.name ? error.name : 'Error';
    return Response.json({
      success: false,
      error_type: name,
      error_code: name,
      error: scrub(error && error.message ? error.message : error),
    }, { status: 502 });
  }
}