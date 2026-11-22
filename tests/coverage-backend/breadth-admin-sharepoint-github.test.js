// Functions covered: syncSourceBatchToGithub, createGithubPR, listOpenPullRequests,
//   getGithubCommitActivity, getSharePointContractors, getSharePointServices,
//   getSharePointStores, bulkUpdateSharePointServices, exportQuotesToSharePoint,
//   exportMaterialOrdersToSharePoint, exportFinancialReportsToSharePoint,
//   importSharePointQuotations, createSharePointCustomerFolder, exportSoldQuoteDocuments
// Finding IDs: S28 / T2 (in-app commits to main), S18 (listOpenPullRequests open to any
//   login), S10 (createSharePointCustomerFolder has no caller check), D9 (capped lists),
//   D13 (duplicate payment records), M2 (sub-regions)
// Plain English:
//  - The GitHub sync lets an admin commit straight to `main` (force-moving the ref), which
//    deploys the EC2 mirror with no tests. Pull requests are always drafts against main.
//  - SharePoint exports push quotes / materials / payments into lists. NEW: the batch
//    results are matched to quotes by position, so if Microsoft returns them out of order
//    a quote is stamped with another quote's SharePoint id.
//  - The bulk price tool can turn catalogue prices negative (subtract >= 100%).
//  - The sold-job document archive only knows four region names; a sold job in any other
//    region (BC short name, Alberta, GTA, ...) is never archived.
// All Graph / GitHub traffic is answered by in-file fetch responders (no network).
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

// ---- fake Microsoft Graph for SharePoint lists ---------------------------------
function graph(env, { lists = {}, batch } = {}) {
  env.onFetch(/graph\.microsoft\.com\/v1\.0\/sites\/root$/, () => ({ json: { siteCollection: { hostname: 'tenant.example.test' } } }));
  env.onFetch(/\/sites\/[^/]+:\/sites\//, () => ({ json: { id: 'site1' } }));
  env.onFetch(/\/sites\/site1\/lists(\?|$)/, (req) => {
    const m = decodeURIComponent(req.url).match(/displayName eq '([^']+)'/);
    if (req.method === 'POST') return { json: { id: `new-${req.json.displayName}` } };
    const all = Object.keys(lists).map((name) => ({ id: `list-${name}`, displayName: name }));
    return { json: { value: m ? all.filter((l) => l.displayName === m[1]) : all } };
  });
  env.onFetch(/\/lists\/list-[^/]+\/items\?/, (req) => {
    const name = decodeURIComponent(req.url).match(/lists\/list-([^/]+)\/items/)[1];
    return { json: { value: (lists[name] || []).map((fields, i) => ({ id: `item-${i}`, fields })) } };
  });
  env.onFetch(/\$batch/, (req) => {
    const reqs = req.json.requests;
    const responses = batch ? batch(reqs) : reqs.map((r) => ({ id: r.id, status: r.method === 'POST' ? 201 : 200, body: { fields: { id: `sp-${r.body?.fields?.Title || r.body?.Title}` } } }));
    return { json: { responses } };
  });
}
const batchBodies = (env) => env.fetchCalls(/\$batch/).flatMap((c) => c.json.requests);

describe('syncSourceBatchToGithub (S28 / T2)', () => {
  const github = (env, { branchExists = true } = {}) => {
    env.onFetch(/git\/refs\/heads\/main$/, (req) => (req.method === 'PATCH' ? { json: {} } : { json: { object: { sha: 'main-sha' } } }));
    env.onFetch(/git\/refs\/heads\/feature-x$/, (req) => {
      if (req.method === 'PATCH') return { json: {} };
      return branchExists ? { json: { object: { sha: 'feat-sha' } } } : { status: 404, json: {} };
    });
    env.onFetch(/git\/refs$/, () => ({ status: 201, json: {} }));
    env.onFetch(/git\/commits\/[a-z-]+$/, () => ({ json: { tree: { sha: 'tree-0' } } }));
    env.onFetch(/git\/blobs$/, () => ({ json: { sha: 'blob-1' } }));
    env.onFetch(/git\/trees$/, () => ({ json: { sha: 'tree-1' } }));
    env.onFetch(/git\/commits$/, () => ({ json: { sha: 'commit-1', html_url: 'https://github.example.test/c/1' } }));
  };

  it('non-admins are refused; branch and files are required', async () => {
    const rep = await setup('syncSourceBatchToGithub', { user: staff.dataAdmin() });
    expect((await rep.fn.call({ branch: 'main', files: [{ path: 'a', content: 'b' }] })).status).toBe(403);
    expect(rep.env.fetchCalls()).toEqual([]);
    const { fn } = await setup('syncSourceBatchToGithub', { user: staff.admin() });
    expect((await fn.call({ files: [{ path: 'a' }] })).status).toBe(400);
    expect((await fn.call({ branch: 'x', files: [] })).status).toBe(400);
  });

  it('commits a batch to a new branch created from main', async () => {
    const { env, fn } = await setup('syncSourceBatchToGithub', { user: staff.admin() });
    github(env, { branchExists: false });
    const res = await fn.call({ branch: 'feature-x', message: 'sync', files: [{ path: 'src/a.js', content: 'x' }] });
    expect(res.json).toMatchObject({ ok: true, branch_created: true, parent: 'main-sha', commit: 'commit-1', files_committed: 1 });
    const tree = env.fetchCalls(/git\/trees$/)[0].json;
    expect(tree).toEqual({ base_tree: 'tree-0', tree: [{ path: 'src/a.js', mode: '100644', type: 'blob', sha: 'blob-1' }] });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S28: the app refuses to commit to main (main deploys EC2 with no test gate)', async () => {
    const { env, fn } = await setup('syncSourceBatchToGithub', { user: staff.admin() });
    github(env);
    const res = await fn.call({ branch: 'main', files: [{ path: 'src/a.js', content: 'evil' }] });
    expect(env.fetchCalls(/git\/refs\/heads\/main$/).filter((c) => c.method === 'PATCH')).toEqual([]);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('CURRENT BEHAVIOUR: the branch ref is moved with force:true (rewrites branch history)', async () => {
    const { env, fn } = await setup('syncSourceBatchToGithub', { user: staff.admin() });
    github(env);
    await fn.call({ branch: 'feature-x', files: [{ path: 'a', content: 'b' }] });
    const patch = env.fetchCalls(/git\/refs\/heads\/feature-x$/).find((c) => c.method === 'PATCH');
    expect(patch.json).toEqual({ sha: 'commit-1', force: true });
  });
});

describe('createGithubPR', () => {
  it('opens a draft PR into main; on 422 returns the existing open PR', async () => {
    const { env, fn } = await setup('createGithubPR', { user: staff.admin() });
    env.onFetch(/\/pulls$/, () => ({ status: 201, json: { number: 7, html_url: 'https://github.example.test/pr/7', draft: true } }));
    const res = await fn.call({ branch: 'feature-x', title: 'T' });
    expect(res.json).toMatchObject({ ok: true, pr_number: 7, draft: true, base: 'main' });
    expect(env.fetchCalls(/\/pulls$/)[0].json).toMatchObject({ head: 'feature-x', base: 'main', draft: true, title: 'T' });

    const again = await setup('createGithubPR', { user: staff.admin() });
    again.env.onFetch(/\/pulls$/, () => ({ status: 422, json: { message: 'exists' } }));
    again.env.onFetch(/\/pulls\?head=/, () => ({ json: [{ number: 5, html_url: 'u5' }] }));
    expect((await again.fn.call({ branch: 'feature-x' })).json).toEqual({ ok: true, pr_number: 5, pr_url: 'u5', existing: true });
    expect((await again.fn.call({})).status).toBe(400);
  });

  it('refuses non-admins', async () => {
    const { fn } = await setup('createGithubPR', { user: staff.finance() });
    expect((await fn.call({ branch: 'x' })).status).toBe(403);
  });
});

describe('listOpenPullRequests (S18)', () => {
  const gh = (env) => {
    env.onFetch(/\/user\/repos/, () => ({ json: [{ name: 'secret-repo', full_name: 'org/secret-repo', private: true, owner: { login: 'org' } }] }));
    env.onFetch(/\/repos\/org\/secret-repo\/pulls/, () => ({ json: [{ id: 1, number: 3, title: 'Payroll export', user: { login: 'dev' }, head: { ref: 'f' }, base: { ref: 'main' } }] }));
  };
  it('lists open PRs across owned repos', async () => {
    const { env, fn } = await setup('listOpenPullRequests', { user: staff.admin() });
    gh(env);
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ total_repos: 1, total_open_prs: 1 });
    expect(r.pull_requests[0]).toMatchObject({ number: 3, repo: { private: true }, base: { ref: 'main' } });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S18: a subcontractor cannot list the company private repositories', async () => {
    const { env, fn } = await setup('listOpenPullRequests', { user: staff.subcontractor() });
    gh(env);
    const res = await fn.call({});
    expect(res.json?.repositories ?? []).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });
});

describe('getGithubCommitActivity', () => {
  it('uses the repo/branch from Settings and detects the Base44 webhook', async () => {
    const { env, fn } = await setup('getGithubCommitActivity', {
      user: staff.admin(),
      data: { AppSettings: [{ key: 'github_sync_repo', value: 'https://github.com/acme/app.git' }, { key: 'github_sync_branch', value: 'dev' }] },
    });
    env.onFetch(/\/repos\/acme\/app\/commits\?sha=dev/, () => ({ json: [{ sha: 'abcdef1234', commit: { message: 'Fix\nbody', author: { name: 'Dev', date: '2026-11-01' }, verification: { verified: true } } }] }));
    env.onFetch(/\/repos\/acme\/app\/hooks/, () => ({ json: [{ active: true, config: { url: 'https://hooks.base44.example.test' }, events: ['push'] }] }));
    const r = (await fn.call({})).json;
    expect(r).toMatchObject({ repo: 'acme/app', branch: 'dev', native_sync_active: true });
    expect(r.commits[0]).toMatchObject({ sha: 'abcdef1', message: 'Fix', verified: true });
  });

  it('reports a GitHub 404 in the payload with a hint', async () => {
    const { env, fn } = await setup('getGithubCommitActivity', { user: staff.admin() });
    env.onFetch(/\/commits\?sha=main/, () => ({ status: 404, body: 'nf' }));
    const r = await fn.call({});
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ repo: 'tritech647/Tricoast-Os', commits: [] });
    expect(r.json.error).toMatch(/404 — check the repository/);
  });
});

describe('SharePoint list readers', () => {
  it('getSharePointContractors maps list fields with fallbacks', async () => {
    const { env, fn } = await setup('getSharePointContractors', { user: staff.scheduling() });
    graph(env, { lists: { 'Contractor Scopes': [{ id: 1, Title: 'Sub A', Email: 'a@example.test', PhoneNumber: '555-0100', Trade: 'Plumbing', Active: false }] } });
    const r = (await fn.call({})).json;
    expect(r.contractors[0]).toMatchObject({ name: 'Sub A', email: 'a@example.test', phone: '555-0100', trade: 'Plumbing', active: false });
    expect((await fn.call({}, { anonymous: true })).status).toBe(500);
  });

  it('getSharePointServices follows @odata.nextLink pages; getSharePointStores returns items', async () => {
    const s = await setup('getSharePointServices', { user: staff.rep() });
    graph(s.env, { lists: { Services: [{ Title: 'Demo' }] } });
    s.env.onFetch(/items\?\$expand=fields&\$top=2000/, () => ({ json: { value: [{ fields: { Title: 'Demo' } }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next-page' } }));
    s.env.onFetch(/next-page/, () => ({ json: { value: [{ fields: { Title: 'Tile' } }] } }));
    expect((await s.fn.call({})).json).toEqual({ items: [{ Title: 'Demo' }, { Title: 'Tile' }], count: 2 });

    const st = await setup('getSharePointStores', { user: staff.rep() });
    graph(st.env, { lists: { Stores: [{ Title: '7001' }] } });
    expect((await st.fn.call({})).json).toEqual({ items: [{ Title: '7001' }], count: 1 });
    const none = await setup('getSharePointStores', { user: staff.rep() });
    graph(none.env, { lists: {} });
    expect((await none.fn.call({})).status).toBe(404);
  });
});

describe('bulkUpdateSharePointServices', () => {
  const run = async (body) => {
    const { env, fn } = await setup('bulkUpdateSharePointServices', { user: staff.admin() });
    graph(env, { lists: { Services: [] } });
    env.onFetch(/items\/i1\?\$expand=fields/, () => ({ json: { fields: { UnitPrice: '100', Labour: '50.55', Plumbing: '0' } } }));
    env.onFetch(/items\/missing\?\$expand/, () => ({ json: {} }));
    env.onFetch(/items\/i1\/fields$/, () => ({ json: {} }));
    const res = await fn.call(body);
    const patch = env.fetchCalls(/items\/i1\/fields$/)[0];
    return { res, patch: patch?.json };
  };

  it('adds a percentage to non-zero price fields only, rounded to cents', async () => {
    const { res, patch } = await run({ itemIds: ['i1', 'missing'], percentage: 10, operation: 'add' });
    expect(patch).toEqual({ UnitPrice: 110, Labour: 55.61 });
    expect(res.json).toMatchObject({ updated: 1, failed: 1 });
  });

  it('validates input and refuses non-admins', async () => {
    expect((await run({ itemIds: [], percentage: 10, operation: 'add' })).res.status).toBe(400);
    expect((await run({ itemIds: ['i1'], percentage: -5, operation: 'add' })).res.status).toBe(400);
    expect((await run({ itemIds: ['i1'], percentage: 5, operation: 'double' })).res.status).toBe(400);
    const { fn } = await setup('bulkUpdateSharePointServices', { user: staff.salesManager() });
    expect((await fn.call({ itemIds: ['i1'], percentage: 5, operation: 'add' })).status).toBe(403);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-ADM-6: subtracting 150% never writes negative catalogue prices', async () => {
    const { res, patch } = await run({ itemIds: ['i1'], percentage: 150, operation: 'subtract' });
    for (const v of Object.values(patch || {})) expect(v).toBeGreaterThanOrEqual(0);
    expect(res.status).toBe(400);
  });
});

describe('exportQuotesToSharePoint', () => {
  const quotes = [
    { id: 'Q1', customer_name: 'First Test', status: 'Sold', subtotal: 1000, total: 1130, created_date: '2026-10-01T00:00:00Z' },
    { id: 'Q2', customer_name: 'Second Test', status: 'Sent', sharepoint_id: '77', notes: 'x'.repeat(300), created_date: '2026-10-02T00:00:00Z' },
  ];

  it('POSTs new quotes, PATCHes ones already in SharePoint, stores the new SharePoint id', async () => {
    const { env, fn } = await setup('exportQuotesToSharePoint', { user: staff.admin(), data: { Quote: quotes } });
    graph(env, { lists: { Quotations: [{ id: 77 }] } });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ created: 1, updated: 1, total: 2, errors: [] });
    const reqs = batchBodies(env);
    const patch = reqs.find((r) => r.method === 'PATCH');
    expect(patch.url).toMatch(/items\/item-0\/fields$/);
    expect(patch.body.Notes).toHaveLength(255);
    expect(env.records('Quote').find((q) => q.id === 'Q1').sharepoint_id).toBe('sp-First Test');
  });

  // When fixed, change it.fails to it
  // exportQuotesToSharePoint/entry.ts:104-110 matches $batch responses to quotes by array
  // position; Graph does not guarantee response order (each response carries its id).
  it.fails('KNOWN BUG NEW-ADM-5: an out-of-order $batch response does not stamp a quote with another quote\'s SharePoint id', async () => {
    const both = [quotes[0], { ...quotes[1], sharepoint_id: undefined, customer_name: 'Second Test' }];
    const { env, fn } = await setup('exportQuotesToSharePoint', { user: staff.admin(), data: { Quote: both } });
    graph(env, {
      lists: { Quotations: [] },
      batch: (reqs) => reqs.map((r) => ({ id: r.id, status: 201, body: { fields: { id: `sp-${r.body.fields.Title}` } } })).reverse(),
    });
    await fn.call({});
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q.sharepoint_id]));
    expect(byId).toEqual({ Q1: 'sp-First Test', Q2: 'sp-Second Test' });
  });

  it('refuses non-admins', async () => {
    const { fn } = await setup('exportQuotesToSharePoint', { user: staff.finance() });
    expect((await fn.call({})).status).toBe(403);
  });
});

describe('exportMaterialOrdersToSharePoint', () => {
  it('exports only materials of sold quotes; creates the list when missing; counts batch errors', async () => {
    const { env, fn } = await setup('exportMaterialOrdersToSharePoint', {
      user: staff.admin(),
      data: {
        Quote: [{ id: 'Q1', status: 'Sold', quote_number: 'TC-1' }, { id: 'Q2', status: 'Sent' }],
        MaterialLineItem: [
          { id: 'm1', quote_id: 'Q1', material: 'Tile', quantity: 40, unit_price: 3.5 },
          { id: 'm2', quote_id: 'Q1', material: '' },
          { id: 'm3', quote_id: 'Q2', material: 'Grout' },
        ],
      },
    });
    graph(env, { lists: {}, batch: (reqs) => reqs.map((r) => ({ id: r.id, status: 400, body: { error: 'bad' } })) });
    const res = await fn.call({});
    expect(env.fetchCalls(/\/sites\/site1\/lists$/).some((c) => c.method === 'POST' && c.json.displayName === 'MaterialOrders')).toBe(true);
    const reqs = batchBodies(env);
    expect(reqs).toHaveLength(1);
    expect(reqs[0].body.fields).toMatchObject({ Title: 'Tile', QuoteNumber: 'TC-1', Quantity: '40', UnitPrice: '3.5' });
    expect(res.json).toMatchObject({ processed: 0, soldQuoteCount: 1, errors: [expect.objectContaining({ materialId: 'm1', status: 400 })] });
  });
});

describe('exportFinancialReportsToSharePoint', () => {
  it('sends only verified payments in TotalVerifiedPayments', async () => {
    const { env, fn } = await setup('exportFinancialReportsToSharePoint', {
      user: staff.admin(),
      data: {
        Quote: [{ id: 'Q1', status: 'Sold', customer_name: 'Pay Test', total: 10000, commission_amount: 900 }, { id: 'Q2', status: 'Sent' }],
        QuoteReport: [{ quote_id: 'Q1', payment_1_amount: 4000, payment_1_verified: true, payment_2_amount: 4000, payment_2_verified: false, payment_3_amount: 2000 }],
      },
    });
    graph(env, { lists: { 'Financial Reports': [] } });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ created: 1, total: 1 });
    const fields = batchBodies(env)[0].body.fields;
    expect(fields).toMatchObject({ QuoteId: 'Q1', TotalVerifiedPayments: 4000, Payment2Verified: false, CommissionAmount: 900 });
  });

  it('CURRENT BEHAVIOUR (D13): with duplicate payment records the OLDEST one is exported', async () => {
    const { env, fn } = await setup('exportFinancialReportsToSharePoint', {
      user: staff.admin(),
      data: {
        Quote: [{ id: 'Q1', status: 'Sold' }],
        QuoteReport: [
          { quote_id: 'Q1', payment_1_amount: 1, created_date: '2026-01-01T00:00:00Z' },
          { quote_id: 'Q1', payment_1_amount: 4000, created_date: '2026-06-01T00:00:00Z' },
        ],
      },
    });
    graph(env, { lists: { 'Financial Reports': [] } });
    await fn.call({});
    expect(batchBodies(env)[0].body.fields.Payment1Amount).toBe(1);
  });
});

describe('importSharePointQuotations', () => {
  it('imports new SharePoint quotations once, resolving the customer and HD fee', async () => {
    const { env, fn } = await setup('importSharePointQuotations', {
      user: staff.admin(),
      data: { Quote: [{ id: 'existing', sharepoint_id: '1' }] },
    });
    graph(env, {
      lists: {
        Quotations: [
          { id: 1, Title: 'Already' },
          { id: 2, Title: 'Fallback Name', CustomerLookupId: 9, Status: 'In Progress', TotalCost: '10000', MaterialCost: '2500', Tax: '1300', Totalaftertax: '11300', QuoteDate: '2026-03-04T05:00:00Z', HomeDepo_x0020_12_x0025_: '1,250.50' },
          { id: 3, Status: 'Weird', TotalCost: '500' },
        ],
        Customers: [{ id: 9, Title: 'Sp Customer', Email: 'sp@example.test' }],
      },
    });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ imported: 2, skipped: 1, total: 3 });
    const q2 = env.records('Quote').find((q) => q.sharepoint_id === '2');
    expect(q2).toMatchObject({
      quote_number: 'SP-2', customer_name: 'Sp Customer', customer_email: 'sp@example.test', status: 'In-progress',
      subtotal: 10000, service_total: 7500, total: 11300, quote_date: '2026-03-04', management_fee: 1250.5, management_fee_enabled: true,
    });
    const q3 = env.records('Quote').find((q) => q.sharepoint_id === '3');
    expect(q3).toMatchObject({ status: 'Draft', total: 500, customer_name: 'Customer Unknown' });
    // second run imports nothing
    expect((await fn.call({})).json.imported).toBe(0);
  });
});

describe('createSharePointCustomerFolder / exportSoldQuoteDocuments', () => {
  const sp = (env) => {
    graph(env);
    env.onFetch(/\/sites\/site1\/drives$/, () => ({ json: { value: [{ id: 'drive1', name: '3.0 Sales' }] } }));
    env.onFetch(/\/drives\/drive1\/root:/, () => ({ json: { id: 'f1' } }));
    env.onFetch('https://files.example.test/signed.pdf', () => ({ body: '%PDF signed' }));
  };
  const soldQuote = { id: 'Q1', status: 'Sold', region: 'Ontario', quote_number: 'TC-9', sales_rep_name: 'Rep/One', customer_name: 'Cust: Name', signed_contract_url: 'https://files.example.test/signed.pdf' };

  it('skips non-status changes and non-sold quotes without generating anything', async () => {
    const { env, fn } = await setup('createSharePointCustomerFolder', { data: { Quote: [{ ...soldQuote, status: 'Sent' }] } });
    expect((await fn.call({ data: { id: 'Q1', status: 'Sold' }, changed_fields: ['notes'] })).json.skipped).toBe(true);
    expect((await fn.call({ data: { id: 'Q1', status: 'Sent' } })).json.skipped).toBe(true);
    expect((await fn.call({ quote_id: 'Q1' })).json.reason).toMatch(/not Sold/);
    expect((await fn.call({})).status).toBe(400);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('generates the four PDFs and uploads them plus the signed contract into Consultant/Customer', async () => {
    const { env, fn } = await setup('createSharePointCustomerFolder', { user: staff.admin(), data: { Quote: [soldQuote] } });
    sp(env);
    const res = await fn.call({ quote_id: 'Q1' });
    expect(res.json).toMatchObject({ success: true, folder: 'RepOne/Cust Name', filesUploaded: { pdfs: 4, contract: true, attachments: 0 } });
    expect(env.fetchCalls('https://docraptor.com/docs')).toHaveLength(4);
    const uploads = env.fetchCalls(/\/drives\/drive1\/root:/).map((c) => decodeURIComponent(c.url));
    expect(uploads.some((u) => u.includes('RepOne/Cust Name/TC-9-signed-contract.pdf'))).toBe(true);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: which regions have a SharePoint archive (M2 sub-regions)', () => {
    it('a sold job in region "Alberta" (or GTA, BC short name) is not archived: 500 and no upload', async () => {
      for (const region of ['Alberta', 'GTA', 'BC']) {
        const { env, fn } = await setup('createSharePointCustomerFolder', { data: { Quote: [{ ...soldQuote, region }] } });
        sp(env);
        const res = await fn.call({ quote_id: 'Q1' });
        expect(res.status).toBe(500);
        expect(res.json.error).toMatch(/No SharePoint site mapped/);
        expect(env.fetchCalls(/\/drives\//)).toEqual([]);
      }
    });

    it('exportSoldQuoteDocuments silently counts those jobs as "skipped"', async () => {
      const { env, fn } = await setup('exportSoldQuoteDocuments', {
        user: staff.admin(),
        data: { Quote: [{ ...soldQuote, id: 'Q-on' }, { ...soldQuote, id: 'Q-ab', region: 'Alberta' }, { id: 'Q-x', status: 'Sent', region: 'Ontario' }] },
      });
      sp(env);
      const res = await fn.call({ offset: 0, batchSize: 5 });
      expect(res.json).toMatchObject({ processed: 1, skipped: 1, total: 1, hasMore: false, errors: [] });
    });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot trigger paid PDF renders and SharePoint uploads for any quote id', async () => {
    const { env, fn } = await setup('createSharePointCustomerFolder', { data: { Quote: [soldQuote] } });
    sp(env);
    const res = await fn.call({ quote_id: 'Q1' }, { anonymous: true });
    expect(env.fetchCalls('https://docraptor.com/docs')).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });

  it('exportSoldQuoteDocuments refuses non-admins', async () => {
    const { fn } = await setup('exportSoldQuoteDocuments', { user: staff.salesManager() });
    expect((await fn.call({})).status).toBe(403);
  });
});
