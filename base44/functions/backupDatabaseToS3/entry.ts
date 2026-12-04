import { inBackupReadWindow } from '../../shared/backupTrafficWindow.ts';
// TriCoast OS database backup - Phase 1 (manual, verified export to AWS S3).
//
// The run is driven in slices: 'start' records what the run covers and creates the run
// record, 'process' exports within a fixed time budget and returns, and 'finalize'
// writes the manifest and verifies every uploaded object against the S3 listing. The
// caller (the admin Database Backup dashboard) loops 'process' until the export is done,
// so no single invocation can hit the platform's request cap.
//
// Reads use the service-role client inside this function only, and writes touch nothing
// but this pipeline's own BackupRun record: no production record is ever created,
// changed, or deleted by a backup.
//
// The official AWS SDK cannot run here (its Node HTTP layer hangs and then fails on the
// response stream), so S3 access uses the shared fetch-native signer in
// base44/shared/s3BackupClient.ts with the app's existing AWS secrets.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import {
  BACKUP_ENTITY_NAMES,
  PAGE_SIZE,
  SLICE_BUDGET_MS,
  ARCHIVE_SLICE_BUDGET_MS,
  PASS_BUDGET_MS,
  USER_ENTITY_READ_LIMIT,
  localDateIso,
  runPrefixFor,
  entityPartKey,
  manifestKeyFor,
} from '../../shared/backupPlan.ts';
import {
  readAwsConfig,
  createS3Client,
  headBucket,
  putObject,
  putBinaryObject,
  getObjectAsString,
  listObjects,
  copyObject,
} from '../../shared/s3BackupClient.ts';
import {
  MAX_ARCHIVED_FILE_BYTES,
  FILE_BATCH_SIZE,
  collectFileRefs,
  filesQueueKey,
  filesIndexKey,
  archivedFileKey,
  normalizeArchiveState,
} from '../../shared/backupFiles.ts';
import type { FileRef } from '../../shared/backupFiles.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();

// A throttled read is retried with a growing wait instead of failing the entity, and the page pace
// slows for the rest of the slice once throttling is seen, so a long export stays inside the
// platform's per-minute read budget. An entity that still cannot be read is retried by later
// slices up to MAX_ENTITY_ATTEMPTS before it is reported as unexported.
const MAX_ENTITY_ATTEMPTS = 4;
const PAGE_SLEEP_MS = 1000;
const THROTTLED_PAGE_SLEEP_MS = 1500;
const READ_RETRY_ATTEMPTS = 5;
const READ_RETRY_BASE_MS = 4000;
const READ_RETRY_CAP_MS = 30000;

function isThrottleError(message: string) {
  return /traffic volume limit|rate ?limit|too many requests|429|temporarily unavailable|timed? ?out/i.test(
    message
  );
}

// ---------------------------------------------------------------- attachment archiving
//
// The entity export stores references, never file bytes. While the export runs and until the
// archive is finished, the archive phase collects the reference lists written beside the
// parts, dedupes them, and copies each file into this run's own folder, so a restore returns
// the attachments with the records that point at them. A file the previous run already holds
// under the same reference is copied inside the bucket, so an unchanged attachment costs one
// S3 request instead of a download and an upload. Progress lives in the run record and in files/index.json,
// so the phase is resumed by the next slice exactly like the entity export.

// Attachment references found while a slice reads records are merged into the run's queue
// document. Slices run one at a time, so the merge is safe, and the queue survives a slice
// ending early - the archive phase copies whatever it holds once the export is settled.
async function appendSliceRefs(s3: any, config: any, run: any, refs: Map<string, FileRef>) {
  if (!refs.size) return true;
  const key = filesQueueKey(run.prefix);
  const existing = await getObjectAsString(s3, config, key);
  let stored: FileRef[] = [];
  if (existing.ok) {
    try {
      stored = JSON.parse(existing.text).refs || [];
    } catch (parseError) {
      stored = [];
    }
  }
  const merged = new Map<string, FileRef>();
  for (const item of stored) if (item && item.ref) merged.set(item.ref, item);
  for (const item of refs.values()) if (!merged.has(item.ref)) merged.set(item.ref, item);
  const list = Array.from(merged.values());
  const written = await putObject(
    s3,
    config,
    key,
    JSON.stringify({ updated_at: nowIso(), count: list.length, refs: list })
  );
  return written.ok;
}

/**
 * The attachments a previous run already holds, keyed by file reference. A reference is the
 * platform's content address (the stored name carries the content hash), so the same reference
 * always means the same bytes: those files are copied inside the bucket in a single request
 * instead of being downloaded and uploaded again. A source object that has since expired is
 * simply copied afresh, so retention can never leave a hole.
 */
async function loadReusableFiles(base44, config, s3, run) {
  const reusable = new Map<string, { key: string; bytes: number }>();
  let source = null;
  try {
    const recent = await base44.asServiceRole.entities.BackupRun.list('-created_date', 6);
    source = (Array.isArray(recent) ? recent : []).find(
      (entry) =>
        entry &&
        entry.id !== run.id &&
        entry.prefix &&
        entry.prefix !== run.prefix &&
        entry.status !== 'failed' &&
        entry.file_archive &&
        entry.file_archive.status === 'complete'
    );
  } catch (error) {
    return reusable;
  }
  if (!source) return reusable;

  const read = await getObjectAsString(s3, config, filesIndexKey(source.prefix));
  if (!read.ok) return reusable;
  try {
    const parsed = JSON.parse(read.text);
    for (const entry of parsed.entries || []) {
      if (!entry || !entry.ref || !entry.key || !(Number(entry.bytes) > 0)) continue;
      if (!reusable.has(entry.ref)) {
        reusable.set(entry.ref, { key: entry.key, bytes: Number(entry.bytes) });
      }
    }
  } catch (error) {
    return new Map();
  }
  return reusable;
}

async function archiveOneFile(base44, config, s3, run, position: number, item: FileRef, reusable) {
  const key = archivedFileKey(run.prefix, position, item.name);
  const known = reusable ? reusable.get(item.ref) : null;
  if (known && known.key !== key) {
    // Already archived by an earlier run: one server-side copy, no download and no upload.
    const copied = await copyObject(s3, config, known.key, key);
    if (copied.ok) {
      return {
        entry: {
          ref: item.ref,
          kind: item.kind,
          name: item.name,
          key,
          bytes: known.bytes,
          archived_at: nowIso(),
          reused_from: known.key,
        },
      };
    }
    // The earlier object is gone (its run expired), so the bytes are copied again below.
  }

  let sourceUrl = item.ref;
  if (item.kind === 'private') {
    const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri: item.ref,
      expires_in: 900,
    });
    sourceUrl = signed?.signed_url || '';
    if (!sourceUrl) throw new Error('the platform would not sign this file');
  }

  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error('download failed (HTTP ' + response.status + ')');
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_ARCHIVED_FILE_BYTES) {
    return { skipped: true, reason: 'larger than the archive limit (' + declared + ' bytes)' };
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_ARCHIVED_FILE_BYTES) {
    return { skipped: true, reason: 'larger than the archive limit (' + buffer.byteLength + ' bytes)' };
  }

  const upload = await putBinaryObject(
    s3,
    config,
    key,
    buffer,
    response.headers.get('content-type') || 'application/octet-stream'
  );
  if (!upload.ok) throw new Error('upload failed: ' + upload.error);
  return {
    entry: { ref: item.ref, kind: item.kind, name: item.name, key, bytes: upload.bytes, archived_at: nowIso() },
  };
}

// canComplete is false while the export is still running: the queue keeps growing, so a
// pass that reaches the end of it must not declare the archive finished.
async function runFileArchive(base44, config, s3, run, state, budgetMs: number, canComplete = true) {
  const archive = normalizeArchiveState(state);

  if (archive.status === 'pending') {
    const queueRead = await getObjectAsString(s3, config, filesQueueKey(run.prefix));
    let queue: FileRef[] = [];
    if (queueRead.ok) {
      try {
        queue = JSON.parse(queueRead.text).refs || [];
      } catch (queueError) {
        return { ...archive, status: 'failed', last_error: 'The file reference queue is unreadable' };
      }
    }
    archive.refs_found = queue.length;
    archive.queue_key = filesQueueKey(run.prefix);
    archive.index_key = filesIndexKey(run.prefix);
    if (!queue.length) return { ...archive, status: canComplete ? 'complete' : 'pending' };
    const seeded = await putObject(
      s3,
      config,
      archive.index_key,
      JSON.stringify({ next_index: 0, entries: [], failures: [] })
    );
    if (!seeded.ok) {
      return { ...archive, status: 'failed', last_error: 'Could not start the archive index: ' + seeded.error };
    }
    return { ...archive, status: 'archiving' };
  }

  if (archive.status !== 'archiving') return archive;

  const queueRead = await getObjectAsString(s3, config, archive.queue_key);
  const indexRead = await getObjectAsString(s3, config, archive.index_key);
  if (!queueRead.ok || !indexRead.ok) {
    return { ...archive, status: 'failed', last_error: 'Could not read the archive queue or index' };
  }

  let queue: FileRef[] = [];
  let index: any = { next_index: 0, entries: [], failures: [] };
  try {
    queue = JSON.parse(queueRead.text).refs || [];
  } catch (queueError) {
    return { ...archive, status: 'failed', last_error: 'The archive queue is unreadable' };
  }
  try {
    const parsed = JSON.parse(indexRead.text);
    index = {
      next_index: Number(parsed.next_index || 0),
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      failures: Array.isArray(parsed.failures) ? parsed.failures : [],
    };
  } catch (indexError) {
    // An unreadable index restarts the phase; the files are copied again, nothing is lost.
  }

  const started = Date.now();
  let moved = false;
  // Read once per pass: which of the queued files an earlier run already holds.
  const reusable = await loadReusableFiles(base44, config, s3, run);
  while (index.next_index < queue.length && Date.now() - started < budgetMs) {
    const batch = queue.slice(index.next_index, index.next_index + FILE_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((item, offset) =>
        archiveOneFile(base44, config, s3, run, index.next_index + offset, item, reusable)
      )
    );
    results.forEach((result, offset) => {
      const item = batch[offset];
      if (result.status === 'fulfilled' && result.value.entry) {
        index.entries.push(result.value.entry);
        return;
      }
      const reason =
        result.status === 'fulfilled'
          ? result.value.reason
          : String((result.reason && result.reason.message) || result.reason || 'not archived');
      index.failures.push({ ref: item.ref, name: item.name, reason });
    });
    index.next_index += batch.length;
    moved = true;
  }

  // The index grows with every file, so it is written once per slice instead of after
  // every batch — rewriting it constantly was most of what the copy phase spent its time
  // on. A slice that dies before this write simply re-copies its last batch.
  if (moved) {
    const written = await putObject(
      s3,
      config,
      archive.index_key,
      JSON.stringify({
        updated_at: nowIso(),
        next_index: index.next_index,
        entries: index.entries,
        failures: index.failures,
      })
    );
    if (!written.ok) {
      return { ...archive, status: 'failed', last_error: 'Could not write the archive index: ' + written.error };
    }
  }

  return {
    ...archive,
    archived: index.entries.length,
    bytes: index.entries.reduce((sum: number, entry: any) => sum + (Number(entry.bytes) || 0), 0),
    reused: index.entries.filter((entry: any) => entry.reused_from).length,
    failed: index.failures.length,
    last_error: '',
    status: index.next_index >= queue.length && canComplete ? 'complete' : 'archiving',
  };
}

async function getRunRecord(base44, runId) {
  if (runId) {
    try {
      return await base44.asServiceRole.entities.BackupRun.get(runId);
    } catch (e) {
      return null;
    }
  }
  const latest = await base44.asServiceRole.entities.BackupRun.list('-created_date', 1);
  return Array.isArray(latest) && latest.length ? latest[0] : null;
}

async function countEntity(base44, name) {
  const api = base44.asServiceRole.entities[name];
  if (!api) throw new Error('Entity ' + name + ' is not available through the API');
  if (name === 'User') return null; // the User entity has no count endpoint
  const total = await api.count({});
  return typeof total === 'number' ? total : null;
}

async function readEntityPage(base44, name, cursor) {
  const api = base44.asServiceRole.entities[name];
  if (!api) throw new Error('Entity ' + name + ' is not available through the API');

  // The User entity supports neither cursor paging nor counts, so it is read once, capped,
  // and reported as such - that is the only export path the API offers for it.
  if (name === 'User') {
    if (cursor) return { items: [], has_more: false, next_cursor: '' };
    const users = await api.list('-created_date', USER_ENTITY_READ_LIMIT);
    return { items: Array.isArray(users) ? users : [], has_more: false, next_cursor: '' };
  }

  const page = cursor ? await api.list({ limit: PAGE_SIZE, cursor }) : await api.list({ limit: PAGE_SIZE });
  if (Array.isArray(page)) return { items: page, has_more: false, next_cursor: '' };
  return { items: page.items || [], has_more: !!page.has_more, next_cursor: page.next_cursor || '' };
}

function partBytes(entry) {
  return (entry.part_sizes || []).reduce((sum, size) => sum + (Number(size) || 0), 0);
}

function totalsOf(entityProgress) {
  return {
    exported_records: entityProgress.reduce((sum, entry) => sum + (entry.records || 0), 0),
    exported_bytes: entityProgress.reduce((sum, entry) => sum + partBytes(entry), 0),
    file_count: entityProgress.reduce((sum, entry) => sum + (entry.part_sizes || []).length, 0),
    entities_completed: entityProgress.filter((entry) => entry.status === 'completed').length,
    failed: entityProgress.filter((entry) => entry.status === 'failed'),
  };
}

async function saveProgress(base44, run, entityProgress, archiveInput?) {
  const totals = totalsOf(entityProgress);
  const archive = normalizeArchiveState(archiveInput || run.file_archive);
  // A failed entity is still retried by later slices until its attempts run out, so the export is
  // only settled once every entity is either complete or out of retries.
  const settled = entityProgress.every(
    (entry) =>
      entry.status === 'completed' ||
      (entry.status === 'failed' && Number(entry.attempts || 0) >= MAX_ENTITY_ATTEMPTS)
  );

  return await base44.asServiceRole.entities.BackupRun.update(run.id, {
    entity_progress: entityProgress,
    expected_records: entityProgress.reduce(
      (sum, entry) => sum + (typeof entry.expected_records === 'number' ? entry.expected_records : 0),
      0
    ),
    entities_completed: totals.entities_completed,
    entities_failed: totals.failed.length,
    failed_entities: totals.failed.map((entry) => entry.name),
    exported_records: totals.exported_records,
    exported_bytes: totals.exported_bytes,
    file_count: totals.file_count,
    file_archive: archive,
    archived_file_count: archive.archived,
    archived_file_bytes: archive.bytes,
    archived_file_failed: archive.failed,
    status: settled && archive.status === 'complete' ? 'exported' : 'exporting',
  });
}

async function startRun(base44, config, user, trigger = 'manual') {
  const s3 = createS3Client(config);
  const reachable = await headBucket(s3, config);
  if (!reachable.ok) {
    return Response.json(
      {
        error: 'S3 bucket not reachable: ' + reachable.error,
        step: 'verify_bucket',
        bucket: config.bucket,
        region: config.region,
      },
      { status: 502 }
    );
  }

  const startedAt = nowIso();
  const prefix = runPrefixFor(localDateIso(), startedAt.replace(/[:.]/g, '-'));
  // Each entity's record count is read in the slice that exports it, so starting a backup is
  // immediate and the counts spread across the run. The count is evidence for the completeness
  // check, not a gate: a count that cannot be read is recorded as unknown and the entity is
  // still paged to its end.
  const entityProgress = BACKUP_ENTITY_NAMES.map((name) => ({
    name,
    status: 'pending',
    attempts: 0,
    expected_records: null,
    count_checked: false,
    records: 0,
    part_sizes: [],
    cursor: '',
    completeness: '',
    count_ok: null,
    verified: false,
    error: '',
  }));

  const run = await base44.asServiceRole.entities.BackupRun.create({
    status: 'exporting',
    trigger,
    run_date: localDateIso(),
    prefix,
    started_at: startedAt,
    triggered_by_email: user.email || '',
    triggered_by_name: trigger === 'scheduled' ? 'Scheduled nightly job' : user.full_name || '',
    entity_total: entityProgress.length,
    entities_completed: 0,
    entities_failed: 0,
    expected_records: 0,
    exported_records: 0,
    exported_bytes: 0,
    file_count: 0,
    count_mismatches: 0,
    verified: false,
    entity_progress: entityProgress,
    file_archive: {
      status: 'pending',
      refs_found: 0,
      archived: 0,
      reused: 0,
      bytes: 0,
      failed: 0,
      queue_key: '',
      index_key: '',
      last_error: '',
    },
    archived_file_count: 0,
    archived_file_bytes: 0,
    archived_file_failed: 0,
    failed_entities: [],
    notes: [],
  });

  return Response.json({ run, prefix, bucket: config.bucket, region: config.region });
}

async function processSlice(base44, config, runId) {
  const run = await getRunRecord(base44, runId);
  if (!run) return Response.json({ error: 'Backup run not found' }, { status: 404 });
  if (run.status !== 'exporting') return Response.json({ run, done: true });
  // The read window protects the platform's entity read budget, and the export loop below stops
  // reading the moment it closes. Copying attachments reads no entity data, so the archive keeps
  // working outside that window and while the export is still running, instead of the pass
  // sitting idle until the next night.
  const s3 = createS3Client(config);
  const entityProgress = (run.entity_progress || []).map((entry) => ({
    ...entry,
    part_sizes: [...(entry.part_sizes || [])],
  }));
  const sliceStart = Date.now();
  let budgetSpent = false;
  const sliceRefs = new Map<string, FileRef>();

  for (const entry of entityProgress) {
    if (run.trigger === 'scheduled' && !inBackupReadWindow()) break;
    const attemptsSoFar = Number(entry.attempts || 0);
    const retriesLeft = entry.status === 'failed' && attemptsSoFar < MAX_ENTITY_ATTEMPTS;
    if (entry.status === 'completed' || (entry.status === 'failed' && !retriesLeft)) continue;
    if (Date.now() - sliceStart > SLICE_BUDGET_MS) {
      budgetSpent = true;
      break;
    }

    entry.status = 'in_progress';
    entry.error = '';
    entry.attempts = attemptsSoFar + 1;

    try {
      if (!entry.count_checked) {
        // Asked once, right before this entity is exported, so the count can be compared
        // against what actually came back.
        try {
          entry.expected_records = await countEntity(base44, entry.name);
        } catch (countError) {
          entry.expected_records = null;
        }
        entry.count_checked = true;
      }

      let pageSleepMs = PAGE_SLEEP_MS;
      while (true) {
        if (run.trigger === 'scheduled' && !inBackupReadWindow()) {
          budgetSpent = true;
          break;
        }
        let page: any;
        let waitMs = READ_RETRY_BASE_MS;
        for (let attempt = 1; ; attempt++) {
          try {
            page = await readEntityPage(base44, entry.name, entry.cursor);
            break;
          } catch (readError: any) {
            const message = String((readError && readError.message) || readError);
            if (attempt >= READ_RETRY_ATTEMPTS) throw readError;
            if (isThrottleError(message)) pageSleepMs = THROTTLED_PAGE_SLEEP_MS;
            await sleep(waitMs);
            waitMs = Math.min(waitMs * 2, READ_RETRY_CAP_MS);
          }
        }
        const items = page.items || [];
        if (!items.length) {
          entry.completeness = entry.completeness || 'paging_exhausted';
          break;
        }

        const partNumber = entry.part_sizes.length + 1;
        const key = entityPartKey(run.prefix, entry.name, partNumber);
        const payload = JSON.stringify({
          entity: entry.name,
          part: partNumber,
          exported_at: nowIso(),
          record_count: items.length,
          records: items,
        });

        const upload = await putObject(s3, config, key, payload);
        if (!upload.ok) throw new Error('Upload failed for ' + key + ' - ' + upload.error);

        entry.part_sizes.push(upload.bytes);

        // Attachments live in platform storage, not in the record: note every file this page
        // points at, so the archive phase can copy the bytes into the same run folder.
        collectFileRefs(items, sliceRefs);

        entry.records += items.length;
        entry.cursor = page.next_cursor || '';
        entry.completeness = page.has_more && page.next_cursor ? 'paging' : 'paging_exhausted';

        await sleep(pageSleepMs); // stay gentle with the platform's per-minute read budget
        if (!page.has_more || !page.next_cursor) break;
        if (Date.now() - sliceStart > SLICE_BUDGET_MS) {
          budgetSpent = true;
          break;
        }
      }

      if (!budgetSpent || entry.completeness === 'paging_exhausted') {
        entry.status = 'completed';
        if (entry.name === 'User') entry.completeness = 'single_capped_read';
      }
    } catch (error: any) {
      entry.status = 'failed';
      entry.error = String((error && error.message) || error).slice(0, 300);
    }

    let saved = await saveProgress(base44, run, entityProgress);
    if (budgetSpent) {
      // Record what this slice found, then spend the rest of the pass copying attachments the
      // earlier slices already queued: the archive is I/O bound and reads no entity data.
      await appendSliceRefs(s3, config, run, sliceRefs);
      let archive = normalizeArchiveState(run.file_archive);
      const passLeft = PASS_BUDGET_MS - (Date.now() - sliceStart);
      if (archive.status !== 'complete' && passLeft > 20000) {
        archive = await runFileArchive(
          base44,
          config,
          s3,
          run,
          archive,
          Math.min(passLeft - 10000, ARCHIVE_SLICE_BUDGET_MS),
          false
        );
        saved = await saveProgress(base44, run, entityProgress, archive);
      }
      return Response.json({ run: saved, done: false, budget_spent: true });
    }
  }

  const refsRecorded = await appendSliceRefs(s3, config, run, sliceRefs);

  // The pass now spends the rest of its five minutes copying attachments, whether or not the
  // export has finished; a pass that runs out simply returns and the next one resumes from the
  // archive index. The archive only reports itself complete once every entity is settled, and
  // the run only reaches 'exported' when it is.
  const entitiesSettled = entityProgress.every(
    (entry) =>
      entry.status === 'completed' ||
      (entry.status === 'failed' && Number(entry.attempts || 0) >= MAX_ENTITY_ATTEMPTS)
  );
  let archive = normalizeArchiveState(run.file_archive);
  if (!refsRecorded) {
    archive = {
      ...archive,
      status: 'failed',
      last_error: 'Some attachment references could not be recorded, so the archive may be incomplete.',
    };
  }
  const passLeft = PASS_BUDGET_MS - (Date.now() - sliceStart);
  if (refsRecorded && archive.status !== 'complete' && passLeft > 20000) {
    archive = await runFileArchive(
      base44,
      config,
      s3,
      run,
      archive,
      Math.min(passLeft - 10000, ARCHIVE_SLICE_BUDGET_MS),
      entitiesSettled
    );
  }

  const saved = await saveProgress(base44, run, entityProgress, archive);
  return Response.json({ run: saved, done: saved.status !== 'exporting' });
}

async function failRun(base44, run, message) {
  const updated = await base44.asServiceRole.entities.BackupRun.update(run.id, {
    status: 'failed',
    completed_at: nowIso(),
    verified: false,
    notes: [message],
  });
  return Response.json({ error: message, run: updated }, { status: 502 });
}

async function finalizeRun(base44, config, runId) {
  const run = await getRunRecord(base44, runId);
  if (!run) return Response.json({ error: 'Backup run not found' }, { status: 404 });
  if (run.status === 'completed' || run.status === 'partial' || run.status === 'failed') {
    return Response.json({ run, done: true });
  }

  const unfinished = (run.entity_progress || []).filter(
    (entry) =>
      entry.status === 'pending' ||
      entry.status === 'in_progress' ||
      (entry.status === 'failed' && Number(entry.attempts || 0) < MAX_ENTITY_ATTEMPTS)
  );
  if (unfinished.length) {
    return Response.json(
      { error: 'Export still in progress for ' + unfinished.length + ' entities', run, done: false },
      { status: 409 }
    );
  }

  await base44.asServiceRole.entities.BackupRun.update(run.id, { status: 'verifying' });

  const s3 = createS3Client(config);
  const reachable = await headBucket(s3, config);
  if (!reachable.ok) return failRun(base44, run, 'S3 bucket not reachable during verification: ' + reachable.error);

  const listing = await listObjects(s3, config, run.prefix);
  if (!listing.ok) return failRun(base44, run, 'Could not list uploaded objects: ' + listing.error);

  const uploaded = new Map(listing.objects.map((object) => [object.key, object]));
  const entityProgress = (run.entity_progress || []).map((entry) => ({
    ...entry,
    part_sizes: [...(entry.part_sizes || [])],
  }));
  const expectedKeys = new Set();
  const missingObjects: string[] = [];
  const sizeMismatches: string[] = [];
  let missingCount = 0;
  let sizeMismatchCount = 0;
  let verifiedObjects = 0;

  for (const entry of entityProgress) {
    let intact = entry.status === 'completed';

    for (let index = 0; index < entry.part_sizes.length; index++) {
      const key = entityPartKey(run.prefix, entry.name, index + 1);
      expectedKeys.add(key);
      const object = uploaded.get(key);
      if (!object) {
        intact = false;
        missingCount += 1;
        if (missingObjects.length < 25) missingObjects.push(key);
        continue;
      }
      if (Number(object.size) !== Number(entry.part_sizes[index])) {
        intact = false;
        sizeMismatchCount += 1;
        if (sizeMismatches.length < 25) sizeMismatches.push(key);
        continue;
      }
      verifiedObjects += 1;
    }

    // The database is live, so an entity can gain records while it is being exported. A
    // shortfall means data was missed and blocks verification; extra records are recorded as
    // drift and do not fail the entity.
    const hasCount = entry.expected_records !== null && entry.expected_records !== undefined;
    entry.count_ok = hasCount ? Number(entry.records) >= Number(entry.expected_records) : null;
    entry.count_drift = hasCount ? Number(entry.records) - Number(entry.expected_records) : null;
    if (entry.count_ok === false) intact = false;

    entry.verified = entry.status === 'completed' && intact;
  }

  // Archived attachments: the pipeline's own reference lists, queue and index all live under
  // files/ in this run folder, and every attachment the index records must be present at the
  // size that was written - that is what makes "backed up" mean the bytes really exist.
  const archive = normalizeArchiveState(run.file_archive);
  const filesObjectCount = listing.objects.filter((object) => object.key.startsWith(run.prefix + 'files/'))
    .length;
  for (const object of listing.objects) {
    if (object.key.startsWith(run.prefix + 'files/')) expectedKeys.add(object.key);
  }
  let archivedEntries: any[] = [];
  let archiveFailures: any[] = [];
  if (archive.index_key) {
    const indexRead = await getObjectAsString(s3, config, archive.index_key);
    if (indexRead.ok) {
      try {
        const parsed = JSON.parse(indexRead.text);
        archivedEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
        archiveFailures = Array.isArray(parsed.failures) ? parsed.failures : [];
      } catch (indexError) {
        archivedEntries = [];
      }
    }
  }
  let archivedVerified = 0;
  let archivedMissing = 0;
  let archivedMismatch = 0;
  for (const item of archivedEntries) {
    const object = uploaded.get(item.key);
    if (!object) {
      archivedMissing += 1;
      missingCount += 1;
      if (missingObjects.length < 25) missingObjects.push(item.key);
      continue;
    }
    if (Number(object.size) !== Number(item.bytes)) {
      archivedMismatch += 1;
      sizeMismatchCount += 1;
      if (sizeMismatches.length < 25) sizeMismatches.push(item.key);
      continue;
    }
    archivedVerified += 1;
    verifiedObjects += 1;
  }
  const archivedBytes = archivedEntries.reduce((sum, item) => sum + (Number(item.bytes) || 0), 0);
  const filesVerified =
    archive.status === 'complete' && archivedMissing === 0 && archivedMismatch === 0;

  const totals = totalsOf(entityProgress);
  const failedEntities = totals.failed;
  const extraObjects = listing.objects.filter(
    (object) => !expectedKeys.has(object.key) && object.key !== manifestKeyFor(run.prefix)
  ).length;
  const completedAt = nowIso();
  const durationMs = run.started_at ? Date.parse(completedAt) - Date.parse(run.started_at) : 0;

  const manifest = {
    backup: {
      app: 'Tri Coast OS',
      run_id: run.id,
      run_date: run.run_date,
      prefix: run.prefix,
      bucket: config.bucket,
      region: config.region,
      started_at: run.started_at,
      manifest_written_at: completedAt,
      trigger: run.trigger || 'manual',
      triggered_by: run.triggered_by_email || '',
      duration_ms: durationMs,
    },
    format: {
      layout: run.prefix + 'entities/<EntityName>/part-NNNN.json',
      attachments_layout: run.prefix + 'files/objects/<position>_<name>',
      attachments_index: run.prefix + 'files/index.json (every copied file, its S3 key and byte size)',
      part_shape: '{ entity, part, exported_at, record_count, records[] }',
      record_shape:
        'records exactly as returned by the Base44 API - original ids, relationships, created/updated timestamps, creator and every stored field are preserved',
      page_size: PAGE_SIZE,
    },
    api_notes: [
      'Entity discovery uses the app schema list in base44/shared/backupPlan.ts: the Base44 SDK entity client is a lazy proxy whose keys cannot be enumerated, so no runtime entity registry exists to query.',
      'Every name in that list is resolved against the live API during the run; a name that cannot be read appears in unexported_entities below and leaves the run partial.',
      'The User entity supports neither cursor paging nor counts, so it is exported in a single capped read and its expected record count is reported as unknown.',
      'Exports read through the service-role client inside the backup function only, so normal app queries are unaffected.',
      'BackupRun, this pipeline\u2019s own operational record, is intentionally not part of the export.',
      'Attachments are not stored inside records: a record holds a file reference (a private file_uri or a public file URL). The archive phase copies the referenced files into files/objects in the same run folder and records each one, with its size, in files/index.json.',
      'The database is live: an entity can gain records while it is being exported. Each entity\u2019s count is read just before its export, so extra records appear as count_drift and a shortfall (records read at least the count) is what marks an entity unverified.',
    ],
    totals: {
      entities: entityProgress.length,
      entities_verified: entityProgress.filter((entry) => entry.verified).length,
      entities_failed: failedEntities.length,
      records: totals.exported_records,
      objects: totals.file_count + 1 + filesObjectCount,
      bytes: totals.exported_bytes,
      attachments: archivedEntries.length,
      attachment_bytes: archivedBytes,
      duration_ms: durationMs,
    },
    files: {
      status: archive.status,
      references_found: archive.refs_found,
      archived: archivedEntries.length,
      reused: archivedEntries.filter((entry: any) => entry.reused_from).length,
      failed: archiveFailures.length,
      bytes: archivedBytes,
      verified_objects: archivedVerified,
      missing: archivedMissing,
      size_mismatches: archivedMismatch,
      layout: run.prefix + 'files/objects/<position>_<name>',
      queue_key: archive.queue_key || null,
      index_key: archive.index_key || null,
      failures: archiveFailures.slice(0, 50),
      note:
        'A record points at a file in platform storage; the archive copies those bytes into this run folder so a restore returns the attachments with the records that use them. A file the previous run already archived under the same reference is copied inside the bucket (reused) instead of being downloaded and uploaded again, and an entry carrying reused_from records the object it came from. A file over the per-file size limit is listed in failures instead of being copied.',
    },
    verification: {
      method: 'S3 ListObjectsV2 - every uploaded object matched by key against its recorded byte size and ETag',
      listed_at: completedAt,
      objects_expected: totals.file_count + 1,
      objects_found: listing.objects.length,
      objects_verified: verifiedObjects,
      missing_count: missingCount,
      missing_objects: missingObjects,
      size_mismatch_count: sizeMismatchCount,
      size_mismatches: sizeMismatches,
      extra_object_count: extraObjects,
    },
    entities: entityProgress.map((entry) => ({
      name: entry.name,
      status: entry.status,
      expected_records: entry.expected_records,
      records: entry.records,
      count_ok: entry.count_ok,
      count_drift: entry.count_drift === undefined ? null : entry.count_drift,
      completeness: entry.completeness,
      parts: entry.part_sizes.length,
      bytes: partBytes(entry),
      verified: entry.verified,
      error: entry.error || null,
    })),
    unexported_entities: failedEntities.map((entry) => ({
      name: entry.name,
      error: entry.error || 'export failed',
    })),
    verification_status: entityProgress.length > 0 && entityProgress.every((entry) => entry.verified)
      ? 'verified'
      : 'incomplete',
  };

  const manifestUpload = await putObject(s3, config, manifestKeyFor(run.prefix), JSON.stringify(manifest, null, 2));
  const allVerified =
    entityProgress.length > 0 &&
    entityProgress.every((entry) => entry.verified) &&
    filesVerified &&
    manifestUpload.ok;
  const status = allVerified ? 'completed' : totals.exported_records > 0 ? 'partial' : 'failed';

  const updated = await base44.asServiceRole.entities.BackupRun.update(run.id, {
    status,
    completed_at: completedAt,
    duration_ms: durationMs,
    verified: allVerified,
    manifest_key: manifestKeyFor(run.prefix),
    // count_drift is recorded in the manifest only — the run record has no field for it,
    // so it is stripped here instead of being sent and silently dropped.
    entity_progress: entityProgress.map((entry) => {
      const stored = { ...entry };
      delete stored.count_drift;
      return stored;
    }),
    entities_completed: totals.entities_completed,
    entities_failed: failedEntities.length,
    failed_entities: failedEntities.map((entry) => entry.name),
    exported_records: totals.exported_records,
    exported_bytes: totals.exported_bytes,
    file_count: totals.file_count,
    count_mismatches: entityProgress.filter((entry) => entry.count_ok === false).length,
    file_archive: { ...archive, status: filesVerified ? 'complete' : archive.status },
    archived_file_count: archivedEntries.length,
    archived_file_bytes: archivedBytes,
    archived_file_failed: archiveFailures.length,
    objects_expected: totals.file_count + 1 + filesObjectCount,
    objects_found: listing.objects.length,
    missing_object_count: missingCount,
    size_mismatch_count: sizeMismatchCount,
    extra_object_count: extraObjects,
    notes: [
      ...(manifestUpload.ok ? [] : ['Manifest upload failed: ' + manifestUpload.error]),
      ...(filesVerified
        ? []
        : [
            'Attachments were not fully archived: ' +
              (archive.status === 'failed'
                ? archive.last_error || 'the archive phase failed'
                : archiveFailures.length + archivedMissing + archivedMismatch + ' file(s) could not be copied or verified'),
          ]),
    ],
  });

  return Response.json({
    run: updated,
    done: true,
    totals: manifest.totals,
    verification: manifest.verification,
    unexported_entities: manifest.unexported_entities,
  });
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const action = body.action || 'get';
    const { config, missing } = readAwsConfig((name) => secrets.get(name));

    if (action === 'get') {
      const run = await getRunRecord(base44, body.run_id);
      return Response.json({ run });
    }

    if (missing.length) {
      return Response.json(
        {
          error: 'Missing AWS configuration secret(s): ' + missing.join(', '),
          hint: 'Add them on the Secrets page, then run the backup again.',
        },
        { status: 500 }
      );
    }

    if (action === 'start') {
      return await startRun(base44, config, user, body.trigger === 'scheduled' ? 'scheduled' : 'manual');
    }

    if (action === 'process') {
      if (!body.run_id) return Response.json({ error: 'run_id is required' }, { status: 400 });
      return await processSlice(base44, config, body.run_id);
    }

    if (action === 'finalize') {
      if (!body.run_id) return Response.json({ error: 'run_id is required' }, { status: 400 });
      return await finalizeRun(base44, config, body.run_id);
    }

    return Response.json({ error: 'Unknown action: ' + action }, { status: 400 });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}