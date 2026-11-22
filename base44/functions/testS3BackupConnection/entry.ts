// Admin-only connection test for the AWS S3 backup bucket.
//
// Uses the shared fetch-native AWS signer (base44/shared/s3BackupClient.ts): the official
// AWS SDK's Node HTTP layer does not complete inside the function runtime, so requests are
// signed and sent with fetch instead. The test verifies the bucket, uploads a small
// timestamped JSON file and confirms it through the S3 listing - it needs no object read
// permission, and it never logs or returns a credential value.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { readAwsConfig, createS3Client, headBucket, putObject, listObjects } from '../../shared/s3BackupClient.ts';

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

    const { config, missing } = readAwsConfig((name) => secrets.get(name));
    if (missing.length) {
      return Response.json({
        success: false,
        error: 'Missing AWS configuration secret(s): ' + missing.join(', '),
        hint: 'Add them on the Secrets page, then run this test again.',
      }, { status: 500 });
    }
    accessKeyId = config.accessKeyId;
    secretAccessKey = config.secretAccessKey;

    const client = createS3Client(config);
    const startedAt = Date.now();

    // 1. Verify the bucket exists and these credentials can reach it.
    const head = await headBucket(client, config);
    if (!head.ok) {
      return Response.json({
        success: false,
        step: 'verify_bucket',
        bucket: config.bucket,
        region: config.region,
        http_status: head.status,
        error: scrub(head.error),
      }, { status: 502 });
    }

    // 2. Upload a small timestamped JSON test file.
    const testedAt = new Date().toISOString();
    const objectKey = TEST_PREFIX + 'connection-test-' + testedAt.replace(/[:.]/g, '-') + '.json';
    const body = JSON.stringify({
      test: 'tricoast-os-s3-connection-test',
      bucket: config.bucket,
      region: config.region,
      tested_at: testedAt,
      requested_by: user.email,
      note: 'Connection test only - contains no database data.',
    }, null, 2);

    const upload = await putObject(client, config, objectKey, body);
    if (!upload.ok) {
      return Response.json({
        success: false,
        step: 'upload_test_file',
        bucket: config.bucket,
        region: config.region,
        object_key: objectKey,
        http_status: upload.status,
        error: scrub(upload.error),
      }, { status: 502 });
    }

    // 3. Confirm the file is really in the bucket by finding it in the listing.
    const listing = await listObjects(client, config, TEST_PREFIX);
    if (!listing.ok) {
      return Response.json({
        success: false,
        step: 'confirm_upload',
        bucket: config.bucket,
        region: config.region,
        object_key: objectKey,
        http_status: listing.status,
        error: scrub(listing.error),
      }, { status: 502 });
    }

    const stored = listing.objects.find((object) => object.key === objectKey);
    const confirmed = !!stored && Number(stored.size) === upload.bytes;

    return Response.json({
      success: confirmed,
      bucket: config.bucket,
      region: config.region,
      object_key: objectKey,
      size_bytes: stored ? stored.size : upload.bytes,
      listed_in_bucket: !!stored,
      etag: stored ? stored.etag : upload.etag,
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