// Functions covered: auditBackupRun, listRecoveryPoints, testS3BackupConnection,
//   previewBackupRecords, importRegressionResults, importPlaywrightResults,
//   evaluateReleaseGate, getUpdateAdoption, restoreAutoArchivedSoldJobs, backfillLeadNumbers,
//   importAlbertaServices, flipServiceNumbers, fixServiceNumbers,
//   backfillServiceFrenchTranslations, reviewServiceCatalogSuggestion,
//   migrateSubcontractorTrades, matchInstallersToSubcontractors, testVelocityUngroupedCSV
// Finding IDs: D24 (recovery), D11 (lead numbers), T2 (release gate), P-privacy (lockbox codes)
// Plain English:
//  - Backup audit re-lists the run's S3 files and downgrades a "completed" run to "partial"
//    when anything is missing, alerting admins once. Recovery-point tools only touch the
//    backups/ prefix. Credentials never appear in connection-test errors.
//  - NEW: the backup record preview hides any field containing "pin" (so shipping addresses
//    vanish) but shows lockbox and buzz codes in clear text.
//  - NEW: any logged-in user (even a subcontractor) can paste regression results that the
//    release gate then counts.
//  - Catalog maintenance tools: CSV import, service-number reformat, French backfill,
//    suggestion approval, trade normalisation. NEW: flipServiceNumbers pages by
//    updated_date and then changes updated_date, so it skips records.
// S3 / GitHub / CSV downloads are answered by in-file fetch responders (no network).
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const AWS = { AWS_ACCESS_KEY_ID: 'AKIAFAKEKEY', AWS_SECRET_ACCESS_KEY: 'fakeSecretValue123', AWS_REGION: 'ca-central-1', AWS_S3_BACKUP_BUCKET: 'tc-backups-test' };
const s3Xml = (objects) => `<ListBucketResult>${objects.map((o) => `<Contents><Key>${o.key}</Key><Size>${o.size}</Size><ETag>"e"</ETag></Contents>`).join('')}<IsTruncated>false</IsTruncated></ListBucketResult>`;

// setTimeout is used for retry/rate-limit pauses; run those instantly.
let realSetTimeout;
const instantTimers = () => {
  realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, _ms, ...a) => realSetTimeout(fn, 0, ...a);
};
afterEach(() => {
  if (realSetTimeout) globalThis.setTimeout = realSetTimeout;
  realSetTimeout = null;
});

describe('auditBackupRun', () => {
  const run = (over = {}) => ({
    id: 'run1', status: 'completed', prefix: 'backups/daily/2026-11-20/',
    entity_progress: [
      { name: 'Quote', status: 'completed', records: 10, expected_records: 10, part_sizes: [100] },
      { name: 'Lead', status: 'completed', records: 5, expected_records: 5, part_sizes: [50] },
    ],
    ...over,
  });
  const s3 = (env, objects) => {
    env.onFetch(/tc-backups-test\.s3\.ca-central-1\.amazonaws\.com\/$/, () => ({ status: 200 }));
    env.onFetch(/list-type=2/, () => ({ body: s3Xml(objects) }));
  };
  const allFiles = [
    { key: 'backups/daily/2026-11-20/entities/Quote/part-0001.json', size: 100 },
    { key: 'backups/daily/2026-11-20/entities/Lead/part-0001.json', size: 50 },
    { key: 'backups/daily/2026-11-20/manifest.json', size: 9 },
  ];

  it('passes when every part and the manifest are present with the right sizes', async () => {
    const { env, fn } = await setup('auditBackupRun', { user: staff.admin(), secrets: AWS, data: { BackupRun: [run()] } });
    s3(env, allFiles);
    const r = (await fn.call({ run_id: 'run1' })).json;
    expect(r).toMatchObject({ ok: true, passed: true, objects_listed: 3, manifest: true });
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'audit_passed', severity: 'info', run_id: 'run1' });
    expect(env.records('BackupRun')[0].status).toBe('completed');
    expect(env.emails()).toEqual([]);
  });

  it('a missing part, a size mismatch and a missing manifest downgrade the run and alert admins once', async () => {
    const { env, fn } = await setup('auditBackupRun', { user: staff.admin(), users: [staff.admin({ id: 'a2', email: 'admin2@example.test' })], secrets: AWS, data: { BackupRun: [run()] } });
    s3(env, [{ key: allFiles[0].key, size: 99 }]);
    const r = (await fn.call({ run_id: 'run1' })).json;
    expect(r).toMatchObject({ passed: false, downgraded: true, manifest: false, s3Ok: true });
    expect(r.problems).toEqual(['1 part file(s) missing from S3', '1 part file(s) with a size mismatch', 'manifest.json missing from S3']);
    expect(env.records('BackupRun')[0]).toMatchObject({ status: 'partial', verified: false });
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'audit_failed', severity: 'error' });
    expect(env.integrationCalls('SendEmail').map((c) => c.args.to).sort()).toEqual(['admin2@example.test', 'admin@example.test']);
    // second audit on the now-partial run: no new alert
    await fn.call({ run_id: 'run1' });
    expect(env.integrationCalls('SendEmail')).toHaveLength(2);
  });

  it('record shortfalls and missing AWS secrets are reported as problems', async () => {
    const bad = run({ entity_progress: [{ name: 'Quote', status: 'failed', records: 3, expected_records: 10, part_sizes: [] }] });
    const { fn } = await setup('auditBackupRun', { user: staff.admin(), data: { BackupRun: [bad] } });
    const r = (await fn.call({ run_id: 'run1' })).json;
    expect(r.problems[0]).toMatch(/did not complete: Quote/);
    expect(r.problems[1]).toMatch(/Quote \(3\/10\)/);
    expect(r.problems[2]).toMatch(/Missing AWS configuration secret/);
  });

  it('refuses non-admins and requires run_id', async () => {
    const fin = await setup('auditBackupRun', { user: staff.finance() });
    expect((await fin.fn.call({ run_id: 'x' })).status).toBe(403);
    const { fn } = await setup('auditBackupRun', { user: staff.admin() });
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('listRecoveryPoints / previewBackupRecords', () => {
  it('lists only verified completed daily and monthly points', async () => {
    const { fn } = await setup('listRecoveryPoints', {
      user: staff.admin(),
      data: {
        BackupRun: [
          { id: 'r1', status: 'completed', verified: true, run_date: '2026-11-20', prefix: 'backups/daily/2026-11-20/', exported_records: 100 },
          { id: 'r2', status: 'completed', verified: false },
          { id: 'r3', status: 'partial', verified: true },
        ],
        MonthlyBackup: [{ status: 'completed', verified: true, month_key: '2026-10', target_prefix: 'backups/monthly/2026-10/', source_run_id: 'r0' }],
      },
    });
    const r = (await fn.call({})).json;
    expect(r.points.map((p) => `${p.kind}:${p.run_id}`)).toEqual(['daily:r1', 'monthly:r0']);
    expect(r.points[0].records).toBe(100);
  });

  it('manifest: rejects prefixes outside backups/ and summarises the manifest', async () => {
    const { env, fn } = await setup('listRecoveryPoints', { user: staff.admin(), secrets: AWS });
    expect((await fn.call({ action: 'manifest', prefix: '../secret/' })).status).toBe(400);
    env.onFetch(/manifest\.json$/, () => ({ json: { totals: { records: 3 }, entities: [{ name: 'Quote', records: '3', parts: 1, status: 'completed', verified: true }] } }));
    const r = (await fn.call({ action: 'manifest', prefix: 'backups/daily/x/' })).json;
    expect(r.manifest.entities).toEqual([{ name: 'Quote', records: 3, parts: 1, status: 'completed', verified: true, completeness: '' }]);
    expect((await fn.call({ action: 'nope' })).status).toBe(400);
  });

  const preview = async (records, entity = 'Quote') => {
    const { env, fn } = await setup('previewBackupRecords', { user: staff.admin(), secrets: AWS });
    env.onFetch(/part-0001\.json$/, () => ({ json: { records } }));
    return { env, res: await fn.call({ prefix: 'backups/daily/x/', entity }) };
  };

  it('withholds sensitive entities, masks secret-looking fields and audits the first page', async () => {
    const w = await preview([], 'CustomerCardVault');
    expect(w.res.json).toMatchObject({ withheld: true, records: [] });
    expect(w.env.fetchCalls()).toEqual([]);
    const { env, res } = await preview([{ id: 'q1', customer_signature: 'data:x', total: 10, access_token: 't' }]);
    expect(res.json.records[0]).toEqual({ id: 'q1', customer_signature: '[hidden]', total: 10, access_token: '[hidden]' });
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'recovery_preview', actor_email: 'admin@example.test' });
    expect((await preview([], 'NotAnEntity')).res.status).toBe(400);
  });

  // When fixed, change it.fails to it
  // previewBackupRecords/entry.ts:13 HIDDEN_FIELDS has no lockbox/buzz pattern.
  it.fails('KNOWN BUG NEW-ADM-10: lockbox and buzz codes are masked in the backup preview', async () => {
    const { res } = await preview([{ id: 'q1', lockbox_code: '4321', buzz_code: '#77' }]);
    expect(res.json.records[0]).toMatchObject({ lockbox_code: '[hidden]', buzz_code: '[hidden]' });
  });

  it('CURRENT BEHAVIOUR: any field containing "pin" is hidden, e.g. shipping_address', async () => {
    const { res } = await preview([{ id: 'q1', shipping_address: '1 Test St' }]);
    expect(res.json.records[0].shipping_address).toBe('[hidden]');
  });
});

describe('testS3BackupConnection', () => {
  it('uploads a test object and confirms it in the listing by size', async () => {
    const { env, fn } = await setup('testS3BackupConnection', { user: staff.admin(), secrets: AWS });
    env.onFetch(/amazonaws\.com\/$/, () => ({ status: 200 }));
    env.onFetch((req) => req.method === 'PUT', () => ({ status: 200, headers: { etag: '"abc"' } }));
    env.onFetch(/list-type=2/, () => {
      const put = env.fetchCalls((req) => req.method === 'PUT')[0];
      const key = put.url.split('.amazonaws.com/')[1];
      return { body: s3Xml([{ key, size: Buffer.byteLength(put.body) }]) };
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ success: true, listed_in_bucket: true, bucket: 'tc-backups-test' });
    expect(r.object_key).toMatch(/^backups\/connection-tests\/connection-test-/);
    expect(JSON.parse(env.fetchCalls((req) => req.method === 'PUT')[0].body)).toMatchObject({ requested_by: 'admin@example.test' });
  });

  it('never echoes the secret key in an AWS error', async () => {
    const { env, fn } = await setup('testS3BackupConnection', { user: staff.admin(), secrets: AWS });
    env.onFetch(/amazonaws\.com\/$/, () => ({ status: 403, body: '<Error><Code>AccessDenied</Code><Message>key fakeSecretValue123 / AKIAFAKEKEY denied</Message></Error>' }));
    const r = await fn.call({});
    expect(r.status).toBe(502);
    expect(r.json.error).toBe('AccessDenied: key [redacted] / [redacted] denied');
    expect(r.text).not.toContain('fakeSecretValue123');
  });

  it('reports missing secrets and refuses non-admins', async () => {
    const { fn } = await setup('testS3BackupConnection', { user: staff.admin() });
    expect((await fn.call({})).json.error).toMatch(/AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, AWS_S3_BACKUP_BUCKET/);
    const rep = await setup('testS3BackupConnection', { user: staff.dataAdmin(), secrets: AWS });
    expect((await rep.fn.call({})).status).toBe(403);
  });
});

describe('importRegressionResults (GitHub Actions secret)', () => {
  const vitestReport = {
    startTime: Date.parse('2026-11-20T10:00:00Z'),
    testResults: [{ name: '/runner/work/repo/tests/a.test.js', status: 'passed', assertionResults: [
      { title: 'adds', fullName: 'adds', status: 'passed', duration: 3 },
      { title: 'fails', fullName: 'fails', status: 'failed', duration: 2, failureMessages: ['boom'] },
    ] }],
  };

  it('imports with the right token; a re-post of the same run replaces its rows', async () => {
    const { env, fn } = await setup('importRegressionResults', { secrets: { QA_REGRESSION_IMPORT_TOKEN: 'tok' } });
    const auth = { headers: { Authorization: 'Bearer tok' }, anonymous: true };
    const body = { source: 'vitest', run_id: '42', commit_sha: 'abcdef1234567', report: vitestReport };
    const r = (await fn.call(body, auth)).json;
    expect(r).toMatchObject({ batch_id: 'vitest-42', source: 'Vitest', imported: 2, passed: 1, failed: 1, commit_short: 'abcdef1' });
    await fn.call(body, auth);
    const rows = env.records('QARegressionResult');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ batch_id: 'vitest-42', imported_by_name: 'GitHub Actions', spec_file: 'tests/a.test.js' });
  });

  it('refuses a wrong token and rejects an empty report', async () => {
    const { env, fn } = await setup('importRegressionResults', { secrets: { QA_REGRESSION_IMPORT_TOKEN: 'tok' } });
    expect((await fn.call({ report: vitestReport }, { anonymous: true, headers: { Authorization: 'Bearer nope' } })).status).toBe(401);
    expect((await fn.call({ source: 'vitest', report: { testResults: [] } }, { anonymous: true, headers: { Authorization: 'Bearer tok' } })).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });
});

describe('importPlaywrightResults / evaluateReleaseGate', () => {
  const pwReport = { stats: { startTime: '2026-11-20T10:00:00Z' }, suites: [{ title: 'login.spec.ts', file: 'login.spec.ts', specs: [{ title: 'logs in', tests: [{ results: [{ status: 'passed', duration: 5 }] }] }] }] };

  it('imports a pasted Playwright report for a release', async () => {
    const { env, fn } = await setup('importPlaywrightResults', { user: staff.rep() });
    expect((await fn.call({ json_text: '{bad' })).status).toBe(400);
    const r = (await fn.call({ report: pwReport, release: '1.0.0' })).json;
    expect(r).toMatchObject({ imported: 1, passed: 1, release: '1.0.0', environment: 'Staging' });
    expect(env.records('QARegressionResult')[0]).toMatchObject({ release: '1.0.0', imported_by_email: 'rep@example.test', test_name: 'logs in' });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-ADM-9: a subcontractor cannot paste regression results that the release gate counts', async () => {
    const { env, fn } = await setup('importPlaywrightResults', { user: staff.subcontractor() });
    const res = await fn.call({ report: pwReport, release: '1.0.0' });
    expect(env.records('QARegressionResult')).toEqual([]);
    expect(res.status).toBe(403);
  });

  it('evaluateReleaseGate records criteria on the release; subcontractor refused', async () => {
    const { env, fn } = await setup('evaluateReleaseGate', { user: staff.rep(), data: { QARelease: [{ id: 'R1', version: '1.0.0', branch: 'main', repo: 'tritech647/Tricoast-Os' }] } });
    const r = (await fn.call({ release_id: 'R1' })).json;
    expect(r.errors).toEqual([]);
    const rel = env.records('QARelease')[0];
    expect(Array.isArray(rel.criteria)).toBe(true);
    expect(rel.criteria.length).toBeGreaterThan(0);
    expect(rel.status).toBe('Blocked');
    expect((await fn.call({ release_id: 'missing' })).status).toBe(404);
    const sub = await setup('evaluateReleaseGate', { user: staff.subcontractor() });
    expect((await sub.fn.call({})).status).toBe(403);
  });
});

describe('getUpdateAdoption', () => {
  it('compares each user latest live-app session to the published build', async () => {
    const { env, fn } = await setup('getUpdateAdoption', {
      user: staff.admin(),
      users: [staff.rep(), staff.rep2(), staff.finance()],
      data: {
        AppSessionVersion: [
          { user_email: 'admin@example.test', app_version: 'index-new', app_host: 'tricoast-os.com', last_seen_at: '2026-11-20T10:00:00Z' },
          { user_email: 'rep@example.test', app_version: 'index-old', app_host: 'tricoast-os.base44.app', last_seen_at: '2026-11-19T10:00:00Z' },
          // preview host session is ignored even though it is on the new build
          { user_email: 'rep2@example.test', app_version: 'index-new', app_host: 'preview.example.test', last_seen_at: '2026-11-20T10:00:00Z' },
        ],
      },
    });
    env.onFetch('https://tricoast-os.base44.app/', () => ({ body: '<script src="/assets/index-new.js">' }));
    const r = (await fn.call({})).json;
    expect(r.publishedVersion).toBe('index-new');
    expect(r.counts).toEqual({ total: 4, upToDate: 1, pending: 3, never: 2 });
    expect(r.pending[0]).toMatchObject({ email: 'rep@example.test', state: 'behind', lastSeenVersion: 'index-old' });
  });
});

describe('restoreAutoArchivedSoldJobs', () => {
  it('clears only the auto-archive markers on sold archived jobs and logs each', async () => {
    const { env, fn } = await setup('restoreAutoArchivedSoldJobs', {
      user: staff.salesManager(),
      data: {
        Quote: [
          { id: 'q1', status: 'Sold', lifecycle_state: 'archived', lifecycle_archived_at: '2026-01-01', total: 9000 },
          { id: 'q2', status: 'Sent', lifecycle_state: 'archived' },
          { id: 'q3', status: 'Sold', lifecycle_state: 'archived', is_deleted: true },
          { id: 'q4', status: 'Sold Paid in Full', lifecycle_state: 'trashed' },
        ],
      },
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ success: true, restored: 1, errors: 0 });
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    expect(byId.q1).toMatchObject({ lifecycle_state: 'active', lifecycle_archived_at: null, status: 'Sold', total: 9000 });
    expect(byId.q2.lifecycle_state).toBe('archived');
    expect(byId.q3.lifecycle_state).toBe('archived');
    expect(byId.q4.lifecycle_state).toBe('trashed');
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ quote_id: 'q1', actor_email: 'manager@example.test', new_value: 'active:Sold' });
    expect((await fn.call({})).json.restored).toBe(0);
  });

  it('refuses finance', async () => {
    const { fn } = await setup('restoreAutoArchivedSoldJobs', { user: staff.finance() });
    expect((await fn.call({})).status).toBe(403);
  });
});

describe('backfillLeadNumbers (D11)', () => {
  it('numbers blank leads oldest-first after the highest numeric lead number', async () => {
    const { env, fn } = await setup('backfillLeadNumbers', {
      user: staff.admin(),
      data: {
        Lead: [
          { id: 'a', lead_number: '1500', created_date: '2026-01-01T00:00:00Z' },
          { id: 'b', lead_number: 'HD-9999', created_date: '2026-01-02T00:00:00Z' },
          { id: 'c', created_date: '2026-03-01T00:00:00Z' },
          { id: 'd', created_date: '2026-02-01T00:00:00Z' },
        ],
      },
    });
    const r = (await fn.call({})).json;
    expect(r).toEqual({ success: true, updated_count: 2, next_lead_number: '1503' });
    const n = Object.fromEntries(env.records('Lead').map((l) => [l.id, l.lead_number]));
    expect(n).toEqual({ a: '1500', b: 'HD-9999', c: '1502', d: '1501' });
    const rep = await setup('backfillLeadNumbers', { user: staff.dataAdmin() });
    expect((await rep.fn.call({})).status).toBe(403);
  });
});

describe('importAlbertaServices', () => {
  const csv = [
    'ServiceNumber,Renovation type,Title,Line item,Description,Unit Price,Region,Plumbing,Labour,Electrical,HVAC',
    '10.1,Bath,Demo,Remove tub,"Remove, haul away",1100,Alberta ,0,"1,100",0,0',
    '10.2,Bath,Tile,Wall tile,"Line one',
    'line two",250.5,Alberta,0,0,0,0',
    '10.3,Bath,Dup,Existing,Already here,10,Alberta,0,0,0,0',
    ',,,,,,,',
  ].join('\n');

  it('parses quoted/multi-line CSV, strips number commas, skips existing rows', async () => {
    const { env, fn } = await setup('importAlbertaServices', {
      user: staff.admin(),
      data: { Services: [{ region: 'Alberta', service_number: '10.3', description: 'Already here', renovation_type: 'Bath' }] },
    });
    env.onFetch(/Services-AlbertaMay242026\.csv/, () => ({ body: csv }));
    const r = (await fn.call({})).json;
    expect(r).toEqual({ success: true, inserted: 2, skipped: 1, total: 3 });
    const rows = env.records('Services').filter((s) => s.service_number !== '10.3');
    expect(rows[0]).toMatchObject({ service_number: '10.1', description: 'Remove, haul away', labour: 1100, unit_price: 1100, region: 'Alberta' });
    expect(rows[1]).toMatchObject({ description: 'Line one\nline two', unit_price: 250.5 });
  });

  it('non-admin refused before any download', async () => {
    const { env, fn } = await setup('importAlbertaServices', { user: staff.dataAdmin() });
    expect((await fn.call({})).status).toBe(403);
    expect(env.fetchCalls()).toEqual([]);
  });
});

describe('service number maintenance', () => {
  it('fixServiceNumbers converts 10-10-0086 to 10.10.86 and leaves dotted numbers alone', async () => {
    instantTimers();
    const { env, fn } = await setup('fixServiceNumbers', {
      user: staff.admin(),
      data: { Services: [{ id: 's1', service_number: '10-10-0086' }, { id: 's2', service_number: '3.4' }] },
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ fixed: 1, hasMore: false, examples: [{ before: '10-10-0086', after: '10.10.86' }] });
    expect(env.records('Services').map((s) => s.service_number)).toEqual(['10.10.86', '3.4']);
  });

  it('flipServiceNumbers reverses segments only when the first is longer than the last', async () => {
    instantTimers();
    const { env, fn } = await setup('flipServiceNumbers', {
      user: staff.admin(),
      data: { Services: [{ id: 's1', service_number: '0011-10-10', updated_date: '2025-01-01T00:00:00Z' }, { id: 's2', service_number: '10-10-0011', updated_date: '2025-01-02T00:00:00Z' }] },
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ processed: 2, updated: 1, done: true });
    expect(env.records('Services').map((s) => s.service_number)).toEqual(['10-10-0011', '10-10-0011']);
    const sm = await setup('flipServiceNumbers', { user: staff.salesManager() });
    expect((await sm.fn.call({})).status).toBe(403);
  });

  // When fixed, change it.fails to it
  // flipServiceNumbers/entry.ts:41-45 pages with skip over updated_date ascending, but each
  // flip bumps updated_date, moving the record to the end: the next page skips old records.
  it.fails('KNOWN BUG NEW-ADM-8: running flipServiceNumbers page by page until done flips every record', async () => {
    instantTimers();
    const services = Array.from({ length: 11 }, (_, i) => ({ id: `s${i}`, service_number: `00${10 + i}-10-10`, updated_date: `2025-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
    const { env, fn } = await setup('flipServiceNumbers', { user: staff.admin(), data: { Services: services } });
    let skip = 0;
    for (let i = 0; i < 5; i++) {
      const r = (await fn.call({ skip })).json;
      if (r.done) break;
      skip = r.nextSkip;
    }
    expect(env.records('Services').filter((s) => s.service_number.startsWith('00'))).toEqual([]);
  });
});

describe('backfillServiceFrenchTranslations', () => {
  it('translates only missing French fields via the LLM and writes them back', async () => {
    const { env, fn } = await setup('backfillServiceFrenchTranslations', {
      user: staff.admin(),
      integrations: {
        InvokeLLM: (args) => Object.fromEntries(Object.keys(args.response_json_schema.properties).map((k) => [k, `FR:${k}`])),
      },
      data: {
        Services: [
          { id: 's1', title: 'Demo', title_fr: 'Démolition', description: 'Remove tub' },
          { id: 's2', title: 'Tile', title_fr: 'Carrelage' },
        ],
      },
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ fetched: 2, needing: 1, updated: 1, llmCalls: 1, isEnd: true });
    const s1 = env.records('Services').find((s) => s.id === 's1');
    expect(s1).toMatchObject({ title_fr: 'Démolition', description_fr: 'FR:s1__description_fr' });
    const prompt = env.integrationCalls('InvokeLLM')[0].args.prompt;
    expect(prompt).toContain('Remove tub');
    expect(prompt).not.toContain('Carrelage');
  });

  it('a malformed LLM answer counts as an error and writes nothing', async () => {
    const { env, fn } = await setup('backfillServiceFrenchTranslations', {
      user: staff.admin(),
      integrations: { InvokeLLM: () => 'not json' },
      data: { Services: [{ id: 's1', title: 'Demo' }] },
    });
    expect((await fn.call({})).json).toMatchObject({ errors: 1, updated: 0 });
    expect(env.writes('Services')).toEqual([]);
  });
});

describe('reviewServiceCatalogSuggestion', () => {
  const data = () => ({ ServiceCatalogSuggestion: [{ id: 'sg1', status: 'pending', line_item: 'Niche', description: 'Shower niche', submitted_by_email: 'rep@example.test', submitted_by_name: 'Test Rep', region: 'Ontario', renovation_type: 'Bath' }] });

  it('approve creates one catalog entry per renovation type x region and emails the rep', async () => {
    const { env, fn } = await setup('reviewServiceCatalogSuggestion', { user: staff.finance(), data: data() });
    const r = (await fn.call({ suggestion_id: 'sg1', decision: 'approve', placement: { renovation_types: ['Bath', 'Kitchen', 'Bath'], regions: ['Ontario', 'Alberta'], unit_price: 400, labour: '50' } })).json;
    expect(r.status).toBe('approved');
    const created = env.records('Services');
    expect(created.map((s) => `${s.renovation_type}/${s.region}`).sort()).toEqual(['Bath/Alberta', 'Bath/Ontario', 'Kitchen/Alberta', 'Kitchen/Ontario']);
    expect(created[0]).toMatchObject({ line_item: 'Niche', unit_price: 400, labour: 0 }); // string price ignored
    expect(env.records('ServiceCatalogSuggestion')[0]).toMatchObject({ status: 'approved', reviewed_by_email: 'finance@example.test', catalog_entry_id: created[0].id });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toBe('Service Catalog Suggestion Approved — "Niche"');
    expect((await fn.call({ suggestion_id: 'sg1', decision: 'reject' })).status).toBe(409);
  });

  it('reject creates nothing; reps are refused; bad decision is 400', async () => {
    const { env, fn } = await setup('reviewServiceCatalogSuggestion', { user: staff.contractAdmin(), data: data() });
    expect((await fn.call({ suggestion_id: 'sg1', decision: 'maybe' })).status).toBe(400);
    expect((await fn.call({ suggestion_id: 'sg1', decision: 'reject', notes: 'dup' })).json.status).toBe('rejected');
    expect(env.records('Services')).toEqual([]);
    expect(env.emails()[0].body).toContain('dup');
    const rep = await setup('reviewServiceCatalogSuggestion', { user: staff.rep(), data: data() });
    expect((await rep.fn.call({ suggestion_id: 'sg1', decision: 'approve' })).status).toBe(403);
  });
});

describe('migrateSubcontractorTrades', () => {
  it('maps free-text trades to the valid list and reports unknown ones', async () => {
    const { env, fn } = await setup('migrateSubcontractorTrades', {
      user: staff.admin(),
      data: { Subcontractor: [{ id: 'a', name: 'A', trade: 'Electrician' }, { id: 'b', name: 'B', trade: 'Tile' }, { id: 'c', name: 'C', trade: 'Roofing' }, { id: 'd', name: 'D', trade: 'tub reglazing' }] },
    });
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ total: 4, updated: 2, unchanged: 1 });
    expect(r.errors).toEqual(['ID: c, Name: C, Current Trade: Roofing']);
    expect(Object.fromEntries(env.records('Subcontractor').map((s) => [s.id, s.trade]))).toEqual({ a: 'Electrical', b: 'Tile', c: 'Roofing', d: 'Remediation' });
  });
});

describe('matchInstallersToSubcontractors', () => {
  it('groups badge-list rows by subcontractor (exact, suffix-stripped, partial with warning)', async () => {
    const ws = XLSX.utils.json_to_sheet([
      { 'Company Name': 'Acme Plumbing Inc.', 'First Name': 'Ann', 'Last Name': 'One', 'Type of Trade': 'plumbing', 'Badge EXPIRY date': '2027-01-31', Cell: '555-0101' },
      { 'Company Name': 'acme plumbing', 'First Name': 'Bob', 'Type of Trade': 'weird' },
      { 'Company Name': 'Spark', 'First Name': 'Cy', 'Badge EXPIRY date': 46053 },
      { 'Company Name': 'Unknown Co', 'First Name': 'Dee' },
      { 'Company Name': '', 'First Name': 'NoCo' },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const { env, fn } = await setup('matchInstallersToSubcontractors', {
      user: staff.admin(),
      data: { Subcontractor: [{ id: 'sub1', name: 'Acme Plumbing' }, { id: 'sub2', name: 'Sparky Electric Ltd' }] },
    });
    env.onFetch('https://files.example.test/badges.xlsx', () => new Response(new Uint8Array(buf)));
    const r = (await fn.call({ file_url: 'https://files.example.test/badges.xlsx' })).json;
    expect(r.summary).toEqual({ totalRows: 5, matchedInstallers: 3, unmatchedInstallers: 1, warningsCount: 2 });
    const acme = r.groupedMatches.find((g) => g.subcontractorId === 'sub1');
    expect(acme.installers.map((i) => [i.name, i.trade])).toEqual([['Ann One', 'Plumbing'], ['Bob', 'Labour']]);
    expect(acme.installers[0]).toMatchObject({ license_expiry: '2027-01-31', phone: '555-0101' });
    expect(r.warnings.map((w) => w.reason)).toEqual(['Partial match: "Spark" → "Sparky Electric Ltd"', 'Missing company name or first name']);
    expect(r.noMatches).toEqual([{ companyName: 'Unknown Co', installers: [expect.objectContaining({ name: 'Dee' })] }]);
    expect(env.writes()).toEqual([]);
  });
});

describe('testVelocityUngroupedCSV (leftover from another app, T8)', () => {
  it('CURRENT BEHAVIOUR: fails because this app has no Inventory entity (dead code from another app)', async () => {
    const { fn } = await setup('testVelocityUngroupedCSV', { user: staff.admin() });
    const r = await fn.call({});
    expect(r.status).toBe(500);
    expect(r.json.error).toMatch(/Entity schema Inventory not found/);
  });

  it('with an Inventory entity present it builds an escaped CSV', async () => {
    const { fn } = await setup('testVelocityUngroupedCSV', {
      user: staff.admin(),
      strictEntities: false,
      data: { Inventory: [{ address: 'VELOCITY', export_date: '2026-07-08', is_draft: false, product_name: 'Widget, "large"', prep_center_quantity: 2, trackings: [{ tracking_number: 'T1' }, { tracking_number: 'T2' }], sold_as: 'individual', units_per_pack: 4 }] },
    });
    const r = (await fn.call({})).json;
    expect(r.row_count).toBe(1);
    const line = r.csv.split('\n')[1];
    expect(line).toContain('07/08/2026');
    expect(line).toContain('"Widget, ""large"""');
    expect(line).toContain('"T1, T2"');
    expect(line.endsWith('individual,')).toBe(true);
  });
});
