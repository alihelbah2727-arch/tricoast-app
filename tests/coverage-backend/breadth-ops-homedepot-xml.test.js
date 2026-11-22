// Breadth coverage: Home Depot XML interfaces (inbound status/survey, outbound SFI order).
//
// Functions covered:
//   hdSurveyQuestionnaires, hdSfiStatus, hdLeadStatus, hdSfiOrderOutbound
//
// Finding IDs: NEW-OPS-2 (shared parseXml wraps the root element twice, so a
//   correctly shaped Home Depot payload is rejected by every inbound interface),
//   NEW-OPS-3 (outbound SFI XML does not escape customer data), S10 (outbound
//   SFI push has no caller check).
//
// Plain English: Home Depot posts XML with an API key. These tests check the key
// is required, that status updates land on the right lead / material order, that
// re-sent messages are recognised as duplicates, and that survey questions keep
// a version history when their text changes. Because of NEW-OPS-2, the
// processing tests send a payload shaped to get past the parser bug
// (`<Root>x</Root><Body>…</Body>`); one it.fails test shows a normal payload
// being rejected today.
import { describe, expect, it } from 'vitest';
import { setup, useHarness } from './_helpers.js';
useHarness();

const KEY = 'hd-test-key';
let ipSeq = 0;
const hdCall = (fn, xml, extraHeaders = {}) => fn.call(undefined, {
  anonymous: true,
  rawBody: xml,
  headers: { Authorization: `Bearer ${KEY}`, 'x-forwarded-for': `10.0.0.${++ipSeq}`, ...extraHeaders },
});
// Works around NEW-OPS-2: a sibling element next to <Body> so the parser's
// double-wrapped root still exposes Body where the function looks for it.
const wrapped = (root, inner) => `<?xml version="1.0"?><${root}>x</${root}><Body>${inner}</Body>`;
// What Home Depot actually sends: one root element containing Header and Body.
const normal = (root, inner) => `<?xml version="1.0"?><${root}><Header><Sender>HD</Sender></Header><Body>${inner}</Body></${root}>`;

describe('hdSurveyQuestionnaires', () => {
  const ROOT = 'MI_SurveyQuestionnaireSAM_oa_OB';
  const q = (id, text, answers = '') => `<Question><QuestionID>${id}</QuestionID><QuestionText>${text}</QuestionText><QuestionType>Choice</QuestionType>${answers}</Question>`;

  it('refuses a missing or wrong API key (401, nothing logged) and non-POST (405)', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires', { secrets: { HD_API_KEY: KEY } });
    const bad = await fn.call(undefined, { anonymous: true, rawBody: wrapped(ROOT, q('Q1', 'A?')), headers: { Authorization: 'Bearer nope' } });
    expect(bad.status).toBe(401);
    expect((await fn.call(undefined, { anonymous: true, method: 'GET', headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(405);
    expect(env.writes()).toEqual([]);
  });

  it('refuses everything when HD_API_KEY is not configured (fails closed)', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires');
    const res = await hdCall(fn, wrapped(ROOT, q('Q1', 'A?')));
    expect(res.status).toBe(401);
    expect(res.text).toContain('API key not set');
    expect(env.writes()).toEqual([]);
  });

  it('creates new questions with active answers only, and bumps version + keeps history when text changes', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires', {
      secrets: { HD_API_KEY: KEY },
      data: { HDSurveyQuestion: [{ id: 'hq1', hd_question_id: 'Q1', question_text: 'Old wording?', version: 2, previous_versions: [{ question_text: 'First?', version: 1 }] }] },
    });
    const answers = '<Answer><AnswerID>A1</AnswerID><AnswerText>Yes</AnswerText></Answer><Answer><AnswerID>A2</AnswerID><AnswerText>No</AnswerText><IsActive>false</IsActive></Answer>';
    const res = await hdCall(fn, wrapped(ROOT, q('Q1', 'New wording?', answers) + q('Q2', 'Budget?') + '<Question><QuestionText>No id</QuestionText></Question>'));
    expect(res.status).toBe(200);
    expect(res.text).toContain('Processed 2 of 3 questions');

    const [q1, q2] = ['Q1', 'Q2'].map((id) => env.records('HDSurveyQuestion').find((r) => r.hd_question_id === id));
    expect(q1).toMatchObject({ question_text: 'New wording?', version: 3, is_active: true });
    expect(q1.previous_versions.map((v) => v.question_text)).toEqual(['First?', 'Old wording?']);
    expect(q1.answers).toEqual([
      { hd_answer_id: 'A1', answer_text: 'Yes', is_active: true },
      { hd_answer_id: 'A2', answer_text: 'No', is_active: false },
    ]);
    expect(q2).toMatchObject({ question_text: 'Budget?', question_type: 'Choice', version: 1, previous_versions: [] });

    const log = env.records('HDIntegrationLog')[0];
    expect(log).toMatchObject({ interface_name: ROOT, direction: 'Inbound', processing_status: 'Processed', http_status: 200 });
    expect(log.error_message).toMatch(/missing QuestionID/);
  });

  it('same text again: answers refreshed, version unchanged', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires', {
      secrets: { HD_API_KEY: KEY },
      data: { HDSurveyQuestion: [{ id: 'hq1', hd_question_id: 'Q1', question_text: 'Same?', version: 4, previous_versions: [] }] },
    });
    await hdCall(fn, wrapped(ROOT, q('Q1', 'Same?')));
    expect(env.records('HDSurveyQuestion')[0]).toMatchObject({ version: 4, previous_versions: [], answers: [] });
  });

  it('a payload with no questions is a 400 and the log says Failed', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires', { secrets: { HD_API_KEY: KEY } });
    const res = await hdCall(fn, wrapped(ROOT, '<Nothing>here</Nothing>'));
    expect(res.status).toBe(400);
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Failed', http_status: 400 });
    expect((await hdCall(fn, 'not xml at all')).status).toBe(400);
  });

  // parseXml (base44/shared/hdXmlUtils.ts:88-89) stores parseNode(clean) under
  // the root tag, and parseNode(clean) already contains the root tag, so the
  // result is { Root: { Root: {...} } } and parsed[Root].Body is undefined.
  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-2: a normally shaped HD survey payload (root > Header + Body) is processed', async () => {
    const { env, fn } = await setup('hdSurveyQuestionnaires', { secrets: { HD_API_KEY: KEY } });
    const res = await hdCall(fn, normal(ROOT, q('Q9', 'Normal payload?')));
    expect(res.status).toBe(200);
    expect(env.records('HDSurveyQuestion').map((r) => r.hd_question_id)).toEqual(['Q9']);
  });
});

describe('hdSfiStatus', () => {
  const ROOT = 'MI_SFIOrderCreateStatus_oa_OB';
  const order = (fields) => `<SFIOrder>${Object.entries(fields).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</SFIOrder>`;

  it('maps the HD status onto the material order and stores the THD order number and error details', async () => {
    const { env, fn } = await setup('hdSfiStatus', { secrets: { HD_API_KEY: KEY }, data: { MaterialOrder: [{ id: 'mo1', status: 'Ordered' }] } });
    const res = await hdCall(fn, wrapped(ROOT, order({ HDOrderID: 'HD-77', CompassOrderID: 'mo1', THDOrderNumber: 'THD-9', Status: 'in_progress', StatusDate: '2026-11-01T10:00:00Z', ErrorCode: 'E1', ErrorMessage: 'Late truck' })));
    expect(res.status).toBe(200);
    expect(res.text).toContain('SFI status processed: In Progress');
    expect(env.records('MaterialOrder')[0]).toMatchObject({ status: 'In Progress', thd_order_number: 'THD-9', status_updated_at: '2026-11-01T10:00:00Z', error_code: 'E1', error_details: 'Late truck' });
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Processed', internal_lead_id: 'mo1' });
  });

  it('the same status message twice is acknowledged as a duplicate and does not touch the order again', async () => {
    const { env, fn } = await setup('hdSfiStatus', { secrets: { HD_API_KEY: KEY }, data: { MaterialOrder: [{ id: 'mo1' }] } });
    const xml = wrapped(ROOT, order({ HDOrderID: 'HD-1', CompassOrderID: 'mo1', Status: 'SHIPPED', StatusDate: '2026-11-02' }));
    await hdCall(fn, xml);
    const again = await hdCall(fn, xml);
    expect(again.text).toContain('Duplicate');
    expect(env.writes('MaterialOrder')).toHaveLength(1);
    expect(env.records('HDIntegrationLog').map((l) => l.processing_status)).toEqual(['Processed', 'Duplicate']);
  });

  it('unknown order: acknowledged (so HD stops retrying) but logged as not found; missing ids/status are 400', async () => {
    const { env, fn } = await setup('hdSfiStatus', { secrets: { HD_API_KEY: KEY } });
    const res = await hdCall(fn, wrapped(ROOT, order({ HDOrderID: 'HD-404', Status: 'DELIVERED' })));
    expect(res.status).toBe(200);
    expect(env.records('HDIntegrationLog')[0].error_message).toMatch(/Order not found/);
    expect((await hdCall(fn, wrapped(ROOT, order({ Status: 'DELIVERED' })))).status).toBe(400);
    expect((await hdCall(fn, wrapped(ROOT, order({ HDOrderID: 'HD-1' })))).status).toBe(400);
  });
});

describe('hdLeadStatus', () => {
  const ROOT = 'MI_LeadStatusSAM_oa_OB';
  const status = (fields) => `<LeadStatus>${Object.entries(fields).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</LeadStatus>`;

  it('maps the HD status onto the lead found by booking id and appends a history line to the notes', async () => {
    const { env, fn } = await setup('hdLeadStatus', { secrets: { HD_API_KEY: KEY }, data: { Lead: [{ id: 'L1', booking_id: 'B-100', status: 'New', notes: 'Called once' }] } });
    const res = await hdCall(fn, wrapped(ROOT, status({ HDLeadID: 'B-100', Status: 'ON_HOLD', Reason: 'Customer away', StatusDate: '2026-11-03T12:00:00Z', Notes: 'Back in Dec' })));
    expect(res.status).toBe(200);
    const lead = env.records('Lead')[0];
    expect(lead.status).toBe('On Hold');
    expect(lead.notes.split('\n')[0]).toBe('Called once');
    expect(lead.notes).toMatch(/HD Status → ON_HOLD \(Customer away\): Back in Dec$/);
  });

  it('unknown booking id is a 404 and no lead is touched; duplicate messages are not re-applied', async () => {
    const { env, fn } = await setup('hdLeadStatus', { secrets: { HD_API_KEY: KEY }, data: { Lead: [{ id: 'L1', booking_id: 'B-1', status: 'New' }] } });
    expect((await hdCall(fn, wrapped(ROOT, status({ HDLeadID: 'B-404', Status: 'LOST' })))).status).toBe(404);
    const xml = wrapped(ROOT, status({ HDLeadID: 'B-1', Status: 'LOST', StatusDate: '2026-11-04' }));
    await hdCall(fn, xml);
    await hdCall(fn, xml);
    expect(env.writes('Lead')).toHaveLength(1);
    expect(env.records('Lead')[0].status).toBe('Lost');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: may Home Depot move a lead that is Sold internally? (rule 12)', () => {
    it('an HD CANCELLED message turns an internally Sold lead into "No Opportunity"', async () => {
      const { env, fn } = await setup('hdLeadStatus', { secrets: { HD_API_KEY: KEY }, data: { Lead: [{ id: 'L1', booking_id: 'B-2', status: 'Sold' }] } });
      await hdCall(fn, wrapped(ROOT, status({ HDLeadID: 'B-2', Status: 'CANCELLED' })));
      expect(env.records('Lead')[0].status).toBe('No Opportunity');
    });
  });

  it.fails('KNOWN BUG NEW-OPS-2: a normally shaped HD lead-status payload updates the lead', async () => {
    const { env, fn } = await setup('hdLeadStatus', { secrets: { HD_API_KEY: KEY }, data: { Lead: [{ id: 'L1', booking_id: 'B-3', status: 'New' }] } });
    const res = await hdCall(fn, normal(ROOT, status({ HDLeadID: 'B-3', Status: 'LOST' })));
    expect(res.status).toBe(200);
    expect(env.records('Lead')[0].status).toBe('Lost');
  });
});

describe('hdSfiOrderOutbound', () => {
  const data = (cfg) => ({
    HDIntegrationConfig: cfg ? [cfg] : [],
    MaterialOrder: [{ id: 'mo1', quote_id: 'q1' }],
    MaterialLineItem: [{ id: 'ml1', material_order_id: 'mo1', sku: '100200', material: 'Thinset', quantity: 4, unit_price: 31.5, vendor_name: 'HD' }],
    Quote: [{ id: 'q1', booking_id: 'B-55', quote_number: 'TC-B-55', customer_name: 'Smith & Sons', customer_address: '1 Test St', store_number: '7001' }],
  });
  const active = { interface_name: 'MI_SFIOrderCreate_oa_IB', is_active: true, endpoint_url: 'https://hd-sfi.example.test/order', max_retries: 1, retry_delay_seconds: 0.001, timeout_seconds: 5 };

  it('interface not configured: queues a log entry and sends nothing', async () => {
    const { env, fn } = await setup('hdSfiOrderOutbound', { data: data(null) });
    const res = await fn.call({ order_id: 'mo1' }, { anonymous: true });
    expect(res.json.status).toBe('queued');
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Queued', direction: 'Outbound', error_message: expect.stringMatching(/No config found/) });
    expect(env.fetchCalls()).toEqual([]);
  });

  it('active interface: POSTs the order XML with every line item and logs Processed', async () => {
    const { env, fn } = await setup('hdSfiOrderOutbound', { data: data(active), secrets: { HD_API_Key: 'out-key' } });
    env.onFetch('https://hd-sfi.example.test', () => ({ body: '<ok/>' }));
    const res = await fn.call({ order_id: 'mo1' }, { anonymous: true });
    expect(res.json.status).toBe('success');
    const [sent] = env.fetchCalls('https://hd-sfi.example.test/order');
    expect(sent.headers.authorization).toBe('Bearer out-key');
    expect(sent.body).toContain('<HDLeadID>B-55</HDLeadID>');
    expect(sent.body).toMatch(/<SKU>100200<\/SKU>\s*<Material>Thinset<\/Material>\s*<Quantity>4<\/Quantity>\s*<UnitPrice>31.5<\/UnitPrice>/);
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Processed', http_status: 200 });
  });

  it('HD keeps failing: retries max_retries times then logs Failed and answers 502', async () => {
    const { env, fn } = await setup('hdSfiOrderOutbound', { data: data(active) });
    env.onFetch('https://hd-sfi.example.test', () => ({ status: 503, body: 'down' }));
    const res = await fn.call({ order_id: 'mo1' }, { anonymous: true });
    expect(res.status).toBe(502);
    expect(env.fetchCalls('https://hd-sfi.example.test')).toHaveLength(2);
    expect(env.records('HDIntegrationLog')[0]).toMatchObject({ processing_status: 'Failed', retry_count: 1, error_message: 'HTTP 503: down' });
  });

  // buildSfiOrderXml (hdSfiOrderOutbound/entry.ts:186-213) interpolates customer
  // and material text straight into XML. "Smith & Sons" produces invalid XML that
  // HD will reject. When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-3: customer text is XML-escaped in the outbound order', async () => {
    const { env, fn } = await setup('hdSfiOrderOutbound', { data: data(active) });
    env.onFetch('https://hd-sfi.example.test', () => ({ body: '<ok/>' }));
    await fn.call({ order_id: 'mo1' }, { anonymous: true });
    expect(env.fetchCalls('https://hd-sfi.example.test')[0].body).toContain('<CustomerName>Smith &amp; Sons</CustomerName>');
  });

  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG S10: an anonymous caller cannot push an order to Home Depot', async () => {
    const { env, fn } = await setup('hdSfiOrderOutbound', { data: data(active) });
    const res = await fn.call({ order_id: 'mo1' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.fetchCalls()).toEqual([]);
  });
});
