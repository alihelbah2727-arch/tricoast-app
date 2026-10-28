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

// Minimal Mongo-style matcher for the operators the tested screens use.
export function matchRow(row, q) {
  if (!q || typeof q !== 'object') return true;
  for (const [k, v] of Object.entries(q)) {
    if (k === '$or') {
      if (!Array.isArray(v) || !v.some((sub) => matchRow(row, sub))) return false;
      continue;
    }
    const rv = row ? row[k] : undefined;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      for (const [op, ov] of Object.entries(v)) {
        if (op === '$in') { if (!Array.isArray(ov) || !ov.includes(rv)) return false; }
        else if (op === '$nin') { if (!Array.isArray(ov) || ov.includes(rv)) return false; }
        else if (op === '$ne') { if (rv === ov) return false; }
        else if (op === '$exists') { if (ov && rv == null) return false; if (!ov && rv != null) return false; }
        else if (op === '$gt') { if (!(Number(rv) > Number(ov))) return false; }
        else if (op === '$gte') { if (!(Number(rv) >= Number(ov))) return false; }
        else if (op === '$lt') { if (!(Number(rv) < Number(ov))) return false; }
        else if (op === '$lte') { if (!(Number(rv) <= Number(ov))) return false; }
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

  await page.addInitScript(() => sessionStorage.setItem('vite_cache_version', '16'));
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
    if (url.pathname.endsWith('/User/me')) return json(route, user);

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
        return json(route, { rows: [], truncated: false });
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
      if (req.method() === 'PUT' && suffix) {
        // Optional save-failure injection: tests that exercise the UI's
        // write-error path set fixtures.quotePutError to an HTTP status; the
        // harness then returns that status for every Quote PUT and skips the
        // in-memory mutation so the record stays unchanged. Gated, off by
        // default — existing tests are unaffected.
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

    if (url.pathname.includes('/functions/')) {
      const fn = url.pathname.split('/functions/')[1];
      const body = (() => { try { return req.postDataJSON(); } catch { return null; } })();
      if (req.method() === 'POST') writes.push({ fn, body });
      if (fn === 'listAllUsers') return json(route, { users: [user, ...(fixtures.users || [])] });
      if (fn === 'reactivateQuote') return json(route, { success: true });
      if (fn === 'saveQuoteLineItems') {
        const b = body || {};
        return json(route, { success: true, savedServices: (b.services || []).map((s, i) => ({ ...s, id: 'svc-' + i })), savedMaterials: b.materials || [] });
      }
      if (fn === 'mergePurchaseOrders') {
        const ids = body && Array.isArray(body.poIds) ? body.poIds : [];
        return json(route, { data: { childCount: Math.max(0, ids.length - 1), mergedPONumber: 'PO-MERGED', mergedPOId: ids[0] || 'merged' } });
      }
      // AI Calling dashboard + action functions (Batch 7). The dashboard page
      // reads `data?.data || data`, so we wrap the payload in { data } to match
      // the live SDK response shape. Action functions default to { ok: true };
      // a test can inject a failure for one fn via fixtures.aiCallActionFail.
      if (fn === 'getAICallingDashboard') {
        return json(route, { data: fixtures.aiCallingDashboard || { summary: {}, queue: [], live_calls: [] } });
      }
      if (fn === 'getAICallDetails') {
        return json(route, { data: fixtures.aiCallDetails || { log: {}, lead: {}, can_view_recording: false, assignments: [] } });
      }
      if (fn === 'getAICallRecordingUrl') {
        return json(route, { data: { url: '' } });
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
        return json(route, { data: fixtures.pollInboxResult || { success: true, results: [] } });
      }
      if (fn === 'getQuoteStats' || fn === 'getSystemOverview' || fn === 'getQAOverview') return json(route, {});
      return json(route, {});
    }
    return json(route, {});
  });

  const open = (path) =>
    page.goto((path + (path.includes('?') ? '&' : '?')) + 'app_id=' + APP + '&access_token=fixture&app_base_url=http://127.0.0.1:4174');

  return { reads, writes, errors, db, user, open, matchRow };
}