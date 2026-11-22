// Shared, fully-mocked app harness for the Playwright regression suites.
//
// Every test that imports this is hermetic: it intercepts ALL network traffic,
// aborts anything that is not 127.0.0.1, and answers /api/ from in-memory
// synthetic fixtures. No production Base44 record is ever read or written —
// the suite cannot reach the platform even if a request slips through.
//
// The shape mirrors the live SDK:
//   - list(sort, limit) / filter(query, sort, limit)  -> GET /{entity}        (array)
//   - list({sort,limit,cursor}) / filter(q, {sort,..}) -> GET /{entity}/v2/list (page)
//   - count(query)                                    -> GET /{entity}/count
//   - get(id)                                         -> GET /{entity}/{id}
//   - create / update / delete / bulkCreate / updateMany / deleteMany / aggregate
//
// Tests pass their own fixtures; unknown entities default to [] so a page that
// asks for something the test did not seed renders its empty state, not an error.

import { CACHE_VERSION } from '../../../src/lib/cacheVersion.js';

const APP = '69ebcaa8425be0da00726f40';

export const DEFAULT_USER = {
  id: 'cccccccccccccccccccccccc',
  email: 'fixture@example.invalid',
  full_name: 'Fixture Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

// Compare two range operands on their natural scale: numbers numerically, ISO
// date strings chronologically, anything else lexicographically.
function compareValues(a, b) {
  if (a == null || b == null) return null;
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb ? 0 : (na < nb ? -1 : 1);
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (Number.isFinite(da) && Number.isFinite(db)) return da === db ? 0 : (da < db ? -1 : 1);
  const sa = String(a);
  const sb = String(b);
  return sa === sb ? 0 : (sa < sb ? -1 : 1);
}

// Minimal Mongo-style matcher for the operators the tested screens use.
export function matchRow(row, q) {
  if (!q || typeof q !== 'object') return true;
  for (const [k, v] of Object.entries(q)) {
    if (k === '$or') {
      if (!Array.isArray(v) || !v.some((sub) => matchRow(row, sub))) return false;
      continue;
    }
    // $and: every sub-query must match. financeReadQueries builds its
    // UNSIGNED_SOLD_QUERY this way (three "field is empty" clauses), so without
    // this the unsigned-contract counter silently read 0 in the harness.
    if (k === '$and') {
      if (!Array.isArray(v) || !v.every((sub) => matchRow(row, sub))) return false;
      continue;
    }
    const rv = row ? row[k] : undefined;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      for (const [op, ov] of Object.entries(v)) {
        // Mongo semantics: `$in: [null]` matches a missing/empty field too, which
        // is how the "unsigned contract" clauses express "no signature yet".
        if (op === '$in') {
          if (!Array.isArray(ov)) return false;
          if (!ov.includes(rv) && !(rv == null && ov.includes(null))) return false;
        }
        else if (op === '$nin') { if (!Array.isArray(ov) || ov.includes(rv)) return false; }
        else if (op === '$ne') { if (rv === ov) return false; }
        else if (op === '$exists') { if (ov && rv == null) return false; if (!ov && rv != null) return false; }
        else if (op === '$gt' || op === '$gte' || op === '$lt' || op === '$lte') {
          // Range comparisons arrive as numbers OR as ISO date strings — a KPI
          // aggregate scopes by created_date. Number() of an ISO string is NaN,
          // which silently matched nothing, so compare on each value's own scale.
          const cmp = compareValues(rv, ov);
          if (cmp === null) return false;
          if (op === '$gt' && !(cmp > 0)) return false;
          if (op === '$gte' && !(cmp >= 0)) return false;
          if (op === '$lt' && !(cmp < 0)) return false;
          if (op === '$lte' && !(cmp <= 0)) return false;
        }
        else if (op === '$regex') {
          const flags = v.$options === 'i' ? 'i' : '';
          if (!new RegExp(ov, flags).test(String(rv == null ? '' : rv))) return false;
        }
        else if (op === '$options') { /* handled with $regex */ }
        else { if (rv !== ov) return false; }
      }
    } else {
      if (rv !== v) return false;
    }
  }
  return true;
}

/**
 * Install the mocked /api/ layer on a page. Returns handles to the read/write
 * logs, the in-memory db, the fixture user, and an `open(path)` helper that
 * navigates with a fixture access token so ProtectedRoute lets the page render.
 */
export async function mockApp(page, fixtures = {}) {
  const user = { ...DEFAULT_USER, ...(fixtures.user || {}) };
  const db = {
    Quote: [...(fixtures.quotes || [])],
    Lead: [...(fixtures.leads || [])],
    Customer: [...(fixtures.customers || [])],
    Subcontractor: [...(fixtures.subcontractors || [])],
    Contractor: [...(fixtures.contractors || [])],
    ServiceLineItem: [...(fixtures.serviceLineItems || [])],
    MaterialLineItem: [...(fixtures.materialLineItems || [])],
    ScopeLineItem: [...(fixtures.scopeLineItems || [])],
    QuoteReport: [...(fixtures.quoteReports || [])],
    QuoteAttachment: [...(fixtures.quoteAttachments || [])],
    ScheduleTask: [...(fixtures.scheduleTasks || [])],
    EmailLog: [...(fixtures.emailLogs || [])],
    Notification: [...(fixtures.notifications || [])],
    StoreCatalog: [...(fixtures.stores || [])],
    User: [...(fixtures.users || [])],
    ...fixtures.db,
  };
  const reads = [];
  const writes = [];
  const errors = [];

  // Mutable failure-injection knobs for Batch 9 (failure-handling) tests.
  // Count-based so a test can fail the first N writes then let a retry
  // succeed. `quotePutErrorStatus` controls the status (429, 409, 500…);
  // `quotePutDelayMs` stalls a PUT so tests can exercise the in-flight mutex;
  // `quotePutAbortCount` aborts the request to simulate a network drop.
  const writeFail = {
    quotePutRemaining: fixtures.quotePutFailCount || 0,
    quotePutStatus: fixtures.quotePutErrorStatus || 429,
    quotePutDelayMs: fixtures.quotePutDelayMs || 0,
    quotePutAbortRemaining: fixtures.quotePutAbortCount || 0,
    saveLineItemsRemaining: fixtures.saveLineItemsFailCount || 0,
  };

  // AFS cancellation (Batch P4c). The Cancel Quote dialog reads res.data.success,
  // so the mocked cancelQuote serves the function's own payload. `cancelQuoteFail`
  // fails every call with that status/error; `cancelQuoteFailCount` fails only the
  // first N calls so the retry path can be exercised.
  const cancelFail = {
    remaining: fixtures.cancelQuoteFailCount || (fixtures.cancelQuoteFail ? Infinity : 0),
    status: fixtures.cancelQuoteFail?.status || 403,
    error: fixtures.cancelQuoteFail?.error || 'Only admin, finance and contract admin roles can cancel quotes',
  };

  // Seed the app's dep-cache version with the CURRENT build's value (imported
  // from the app source). A hardcoded stale value makes main.jsx reload the page
  // on every load — the URL grows a fresh ?t= cache-buster each time and no test
  // ever sees a rendered app.
  await page.addInitScript((v) => sessionStorage.setItem('vite_cache_version', v), CACHE_VERSION);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('BROWSER_ERROR', e.message);
  });

  const json = (route, body, status = 200, headers = {}) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers });

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();

    if (url.pathname.includes('public-settings')) return json(route, { id: APP, public_settings: {} });
    if (url.pathname.endsWith('/User/me')) {
      if (fixtures.noUser) return json(route, { error: 'unauthorized' }, 401);
      return json(route, user);
    }

    const match = url.pathname.match(/entities\/([^/]+)(?:\/(.*))?/);
    if (match) {
      const [, entity, suffixRaw = ''] = match;
      const suffix = suffixRaw.split('?')[0];
      const qParam = url.searchParams.get('q');
      const q = qParam ? JSON.parse(qParam) : {};
      const rows = (db[entity] || []).filter((r) => matchRow(r, q));
      const pageShape = { items: rows, has_more: false, next_cursor: null };

      // Reads
      if (req.method() === 'GET' && suffix !== 'aggregate') {
        reads.push({ entity, suffix, q, at: Date.now() });
        if (suffix === 'v2/list') return json(route, pageShape);
        if (suffix === 'count') return json(route, { count: rows.length });
        if (suffix === '') return json(route, rows);
        if (suffix === 'aggregate') return json(route, { rows: [], truncated: false });
        // get by id
        const found = (db[entity] || []).find((r) => r.id === suffix);
        return json(route, found || { id: suffix });
      }
      if (req.method() === 'POST' && suffix === 'aggregate') {
        reads.push({ entity, suffix: 'aggregate', q, at: Date.now() });
        // Compute a real groupBy/sum/avg/min/max/count over the in-memory rows so
        // dashboard analytics (Lead/Quote aggregates, payment totals) are
        // data-driven instead of always empty.
        const aggBody = (() => { try { return req.postDataJSON(); } catch { return null; } })();
        const aQuery = aggBody?.query || {};
        const groupBy = aggBody?.groupBy;
        const sumFields = Array.isArray(aggBody?.sum) ? aggBody.sum : (aggBody?.sum ? [aggBody.sum] : []);
        const matched = (db[entity] || []).filter((r) => matchRow(r, aQuery));
        if (!groupBy) {
          const row = { count: matched.length };
          for (const f of sumFields) row['sum_' + f] = matched.reduce((s, r) => s + (Number(r[f]) || 0), 0);
          return json(route, { rows: [row], truncated: false });
        }
        const groups = new Map();
        for (const r of matched) {
          const key = r[groupBy];
          const k = String(key);
          if (!groups.has(k)) groups.set(k, { [groupBy]: key, count: 0 });
          const g = groups.get(k);
          g.count++;
          for (const f of sumFields) g['sum_' + f] = (g['sum_' + f] || 0) + (Number(r[f]) || 0);
        }
        return json(route, { rows: [...groups.values()], truncated: false });
      }

      // Writes
      const body = (() => { try { return req.postDataJSON(); } catch { return null; } })();
      writes.push({ entity, suffix, method: req.method(), body });
      if (req.method() === 'POST' && suffix === 'bulk') {
        const created = (body || []).map((d, i) => ({ id: 'bulk-' + Date.now() + '-' + i, ...d }));
        (db[entity] = db[entity] || []).push(...created);
        return json(route, created);
      }
      if (req.method() === 'POST' && suffix === '') {
        const created = { id: 'created-' + Date.now(), ...(body || {}) };
        (db[entity] = db[entity] || []).push(created);
        return json(route, created);
      }
      if (req.method() === 'PUT' && suffix === 'bulk' && Array.isArray(body)) {
        // bulkUpdate([{ id, ...fields }]) — one update per record, matched by id.
        const updated = body.map((item) => {
          const row = (db[entity] || []).find((r) => r.id === item.id);
          if (row) Object.assign(row, item);
          return row || item;
        });
        return json(route, updated);
      }
      if (req.method() === 'PUT' && suffix) {
        // Count-based save-failure injection (Batch 9): fail the first N Quote
        // PUTs with a chosen status, optionally after a stall, then let the
        // next attempt succeed. Aborting simulates a network drop. The
        // permanent `quotePutError` fixture (Batch 4) still works afterwards.
        if (entity === 'Quote' && writeFail.quotePutDelayMs) {
          await new Promise((r) => setTimeout(r, writeFail.quotePutDelayMs));
        }
        if (entity === 'Quote' && writeFail.quotePutAbortRemaining > 0) {
          writeFail.quotePutAbortRemaining--;
          return route.abort();
        }
        if (entity === 'Quote' && writeFail.quotePutRemaining > 0) {
          writeFail.quotePutRemaining--;
          return json(route, { error: 'traffic volume limit exceeded' }, writeFail.quotePutStatus);
        }
        if (entity === 'Quote' && fixtures.quotePutError) {
          return json(route, { error: 'simulated save failure' }, fixtures.quotePutError);
        }
        const existing = (db[entity] || []).find((r) => r.id === suffix);
        if (existing) Object.assign(existing, body || {});
        return json(route, existing || { id: suffix, ...(body || {}) });
      }
      if (req.method() === 'PATCH' && suffix === 'update-many') {
        const { query, data } = body || {};
        (db[entity] || []).forEach((r) => { if (matchRow(r, query)) Object.assign(r, data?.$set || data || {}); });
        return json(route, { matched: 0 });
      }
      if (req.method() === 'DELETE') {
        if (suffix) {
          db[entity] = (db[entity] || []).filter((r) => r.id !== suffix);
          return json(route, { id: suffix });
        }
        // deleteMany
        db[entity] = (db[entity] || []).filter((r) => !matchRow(r, body || {}));
        return json(route, { deleted: 0 });
      }
      return json(route, {});
    }

    // Integrations (file uploads): pages that attach a document or badge list
    // call Core.UploadFile and then read file_url off the result. Answer with a
    // stable fake URL so the attach-and-analyse path can be asserted instead of
    // silently receiving undefined.
    if (/integration/i.test(url.pathname)) {
      return json(route, { file_url: fixtures.uploadedFileUrl || 'http://127.0.0.1:4174/files/fixture-upload.pdf' });
    }

    if (url.pathname.includes('/functions/')) {
      const fn = url.pathname.split('/functions/')[1];
      const body = (() => { try { return req.postDataJSON(); } catch { return null; } })();
      if (req.method() === 'POST') writes.push({ fn, body });
      if (fn === 'cancelQuote') {
        if (cancelFail.remaining > 0) {
          if (cancelFail.remaining !== Infinity) cancelFail.remaining--;
          return json(route, { error: cancelFail.error }, cancelFail.status);
        }
        return json(route, { success: true, message: 'Quote cancelled successfully', quote_number: body?.quote_number || '' });
      }
      if (fn === 'listAllUsers') return json(route, { users: [user, ...(fixtures.users || [])] });
      if (fn === 'reactivateQuote') return json(route, { success: true });
      if (fn === 'saveQuoteLineItems') {
        // Count-based partial-save injection (Batch 9): fail the first N
        // calls with a 500 so the UI's "Quote PUT succeeded but line-item
        // save failed" path is exercised; the next attempt succeeds.
        if (writeFail.saveLineItemsRemaining > 0) {
          writeFail.saveLineItemsRemaining--;
          return json(route, { error: 'simulated line-item save failure' }, 500);
        }
        const b = body || {};
        return json(route, { success: true, savedServices: (b.services || []).map((s, i) => ({ ...s, id: 'svc-' + i })), savedMaterials: b.materials || [] });
      }
      if (fn === 'createAfsAddon') {
        // The configurator reads result.data (or the raw body) and expects the
        // new add-on's id back; without one the save path throws and shows an
        // error toast even though the request succeeded.
        const b = body || {};
        return json(route, {
          success: true,
          addonId: b.addonId || 'afs-child-1',
          addonNumber: 'TC-AFS-ADD-1',
        });
      }
      if (fn === 'mergeQuotes') {
        // mergeQuotes returns its payload at the top level; the dialog reads
        // res.mergedQuoteNumber and navigates to res.mergedQuoteId.
        if (fixtures.mergeQuotesFail) {
          return json(route, { error: fixtures.mergeQuotesFail.error || 'merge failed' }, fixtures.mergeQuotesFail.status || 400);
        }
        const ids = body && Array.isArray(body.quoteIds) ? body.quoteIds : [];
        return json(route, {
          success: true,
          mergedQuoteId: ids[0] || 'merged',
          mergedQuoteNumber: 'TC-MERGED-1',
        });
      }
      if (fn === 'mergePurchaseOrders') {
        const ids = body && Array.isArray(body.poIds) ? body.poIds : [];
        return json(route, { success: true, childCount: Math.max(0, ids.length - 1), mergedPONumber: 'PO-MERGED', mergedPOId: ids[0] || 'merged' });
      }
      // AI Calling dashboard + action functions (Batch 7). Backend function
      // responses are served as the RAW body the function returns: the SDK's
      // functions client sets interceptResponses:false, so invoke() resolves to
      // the axios response and `res.data` is exactly this body. Wrapping it in
      // { data } would hand the page { data: { … } } instead of the payload.
      // Action functions default to { ok: true }; a test can inject a failure
      // for one fn via fixtures.aiCallActionFail.
      if (fn === 'getAICallingDashboard') {
        return json(route, fixtures.aiCallingDashboard || { summary: {}, queue: [], live_calls: [] });
      }
      if (fn === 'getAICallDetails') {
        return json(route, fixtures.aiCallDetails || { log: {}, lead: {}, can_view_recording: false, assignments: [] });
      }
      if (fn === 'getAICallRecordingUrl') {
        return json(route, { url: '' });
      }
      const aiActionFns = ['startLeadQualificationCall', 'retryFailedLeadCall', 'cancelQueuedLeadCall', 'clearAICallQueue', 'bulkDeleteAICallQueueRows'];
      if (aiActionFns.includes(fn)) {
        if (fixtures.aiCallActionFail && fixtures.aiCallActionFail.fn === fn) {
          return json(route, { ok: false, reason: fixtures.aiCallActionFail.reason });
        }
        if (fn === 'bulkDeleteAICallQueueRows') {
          const ids = body && Array.isArray(body.queue_ids) ? body.queue_ids : [];
          return json(route, { ok: true, deleted: ids.length, skipped: 0 });
        }
        return json(route, { ok: true });
      }
      if (fn === 'pollOutlookInboxForLeads') {
        return json(route, fixtures.pollInboxResult || { success: true, polled: 0, results: [] });
      }
      // Public-facing flows (Batch 10): public quote view, contract signing,
      // customer portal. Bodies are served raw, matching each function's own
      // Response.json payload, so pages that read res.data get the payload.
      // `signatureFail` makes submitCustomerSignature return a non-2xx so the
      // signing error path is exercised.
      if (fn === 'getPublicQuoteData') {
        return json(route, fixtures.publicQuoteData || {});
      }
      if (fn === 'recordQuoteView') {
        return json(route, { success: true });
      }
      if (fn === 'submitCustomerSignature') {
        if (fixtures.signatureFail) {
          return json(route, { error: fixtures.signatureFail.error || 'failed' }, fixtures.signatureFail.status || 403);
        }
        const b = body || {};
        return json(route, { success: true, quote: { id: b.quote_id, customer_signature: b.customer_signature, status: 'Sold' } });
      }
      if (fn === 'sendEmail') {
        return json(route, { success: true });
      }
      if (fn === 'getQuotePdfUrl' || fn === 'getContractPdfUrl') {
        return json(route, { file_url: 'https://example.invalid/' + fn + '.pdf' });
      }
      // Finance surfaces (Batch F1/F2). Each reads its own payload shape:
      // getSubcontractorPayables -> { rows }, getHighMaterialCostQuotes ->
      // { flagged, threshold_pct }. Defaults are the empty states the pages
      // already render, so unseeded tests are unaffected.
      // Subcontractor invoicing (Batch S1): the page reads subcontractor / jobs /
      // rows / invoices / payouts / totals straight off the raw payload. The
      // default is the empty shape, which renders the page's "no subcontractor"
      // panel — the same thing an unlinked login really gets.
      if (fn === 'getSubcontractorInvoicing') {
        return json(route, fixtures.subcontractorInvoicing || {});
      }
      if (fn === 'getSubcontractorPayables') {
        return json(route, fixtures.subcontractorPayables || { rows: [] });
      }
      if (fn === 'getHighMaterialCostQuotes') {
        return json(route, fixtures.highMaterialCost || { flagged: [], threshold_pct: 30 });
      }
      if (fn === 'getQuoteStats' || fn === 'getSystemOverview') return json(route, {});
      // QA Dashboard (Batch P9): the overview payload is served raw, matching
      // what getQAOverview returns, so QAOverviewTab reads its counts from the
      // fixture instead of rendering every metric as zero.
      if (fn === 'getQAOverview') return json(route, fixtures.qaOverview || {});
      // Installer matching (Batch R2): the page reads summary / groupedMatches /
      // noMatches / warnings straight off the raw payload.
      if (fn === 'matchInstallersToSubcontractors') {
        return json(route, fixtures.installerMatchReport || {
          summary: { totalRows: 0, matchedInstallers: 0, unmatchedInstallers: 0, warningsCount: 0 },
          groupedMatches: [],
          noMatches: [],
          warnings: [],
        });
      }
      return json(route, {});
    }
    return json(route, {});
  });

  const open = (path) =>
    page.goto((path + (path.includes('?') ? '&' : '?')) + 'app_id=' + APP + '&access_token=fixture&app_base_url=http://127.0.0.1:4174');

  // `page` is exposed so a test that drives more than one role against the same
  // browser page can reach it off the harness handle.
  // Hand callers the recorded request that matches `predicate`, so a test can
  // assert on its method, payload and target. expect.poll() resolves to
  // undefined, so `const x = await expect.poll(...).toBeTruthy()` silently
  // yields undefined — callers must use this instead.
  const waitForWrite = async (predicate, timeoutMs = 15000) => {
    const started = Date.now();
    for (;;) {
      const hit = writes.find(predicate);
      if (hit) return hit;
      if (Date.now() - started > timeoutMs) {
        throw new Error('timed out waiting for a matching request');
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  };

  return { page, reads, writes, errors, db, user, open, matchRow, waitForWrite };
}