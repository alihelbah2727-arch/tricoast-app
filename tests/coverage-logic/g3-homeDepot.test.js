/**
 * Modules covered: base44/shared/hdXmlUtils.ts (Home Depot XML interface:
 * parser, builder, API-key check, rate limiter, acknowledgements) and
 * base44/shared/homeDepotPriceLookup.ts (unit-price lookup: cache, direct
 * scrape, LLM fallback, timeout, cache write).
 *
 * Findings:
 *  - NEW-G3-3 parsePrice truncates any price of $1,000+ written without a
 *    thousands comma: "1299.99" -> 129, "$2500" -> 250 (homeDepotPriceLookup.ts:280,
 *    the first alternative \d{1,3}(?:,\d{3})* wins and stops after 3 digits).
 *    Prices reach the rough-materials PO this way from the scraped page and
 *    from an LLM answer given as text.
 *  - NEW-G3-5 parseXml wraps the root element twice: "<X><Body>..</Body></X>"
 *    becomes { X: { X: { Body } } } (hdXmlUtils.ts:88 passes the whole document,
 *    root tag included, to parseNode). The Home Depot functions read
 *    parsed.X.Body (hdLeadCreate/entry.ts:92-95, same pattern in hdLeadStatus,
 *    hdSfiStatus, hdSurveyQuestionnaires), so a root-wrapped Home Depot message
 *    yields no lead id, name or status fields.
 *  - NEW-G3-4 parseXml decodes entities in the wrong order (&amp; first), so
 *    the literal text "&amp;lt;" becomes "<" instead of "&lt;" (hdXmlUtils.ts:75).
 *
 * Plain English: Home Depot sends leads and orders as XML and we answer with
 * XML acknowledgements; these tests check the parser keeps names, attributes,
 * repeated rows and special characters, that the API key and the 60-a-minute
 * limit are enforced, and that a product price lookup uses a fresh cached
 * price, falls back to an AI web search, gives up after its time limit and
 * stores what it found.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  parseXml, buildXml, validateApiKey, checkRateLimit, getSourceIp, getIdempotencyKey, safeGet,
  buildLeadAck, buildStatusAck, buildSfiAck, buildSurveyAck, buildErrorAck,
} from '../../base44/shared/hdXmlUtils.ts';
import { parsePrice, coercePrice, lookupPrice } from '../../base44/shared/homeDepotPriceLookup.ts';

// A tiny stand-in for cheerio: the "HTML" is JSON mapping selector -> { text, attr, n }.
vi.mock('npm:cheerio@1.0.0-rc.12', () => {
  const sel = (spec) => {
    const s = {
      length: spec ? (spec.n ?? 1) : 0,
      first: () => s,
      text: () => spec?.text ?? '',
      attr: (k) => spec?.attr?.[k],
      contents: () => s,
      each: (fn) => { (spec?.each || []).forEach((t, i) => fn(i, { t })); return s; },
    };
    return s;
  };
  return {
    load(html) {
      let page = {};
      try { page = JSON.parse(html); } catch { page = {}; }
      const $ = (q) => (typeof q === 'object' && q && 't' in q ? sel({ text: q.t }) : sel(page[q]));
      return $;
    },
  };
});

afterEach(() => { deactivate(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('hdXmlUtils — parseXml', () => {
  it('parses a lead with namespaces, attributes, repeated rows and entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- comment -->
<ns0:MI_LeadCreate xmlns:ns0="urn:hd">
  <Header><InterfaceName>MI_LeadCreateSAM</InterfaceName></Header>
  <Body>
    <HDLeadID>L-123</HDLeadID>
    <Customer type="residential"><Name>Test &amp; Customer</Name><Phone>555-0100</Phone></Customer>
    <Note lang="en">Buzz &lt;none&gt; &quot;rear&quot; door&apos;s</Note>
    <Item>Tile</Item>
    <Item>Grout</Item>
    <Item>Edge</Item>
    <Empty/>
    <Flag code="Y"/>
  </Body>
</ns0:MI_LeadCreate>`;
    const r = parseXml(xml);
    // Today the root element appears twice (see NEW-G3-5 below).
    const root = r.MI_LeadCreate.MI_LeadCreate;
    expect(root.Header.InterfaceName).toBe('MI_LeadCreateSAM');
    expect(root.Body.HDLeadID).toBe('L-123');
    expect(root.Body.Customer).toEqual({ type: 'residential', Name: 'Test & Customer', Phone: '555-0100' });
    expect(root.Body.Note).toEqual({ _text: 'Buzz <none> "rear" door\'s', lang: 'en' });
    expect(root.Body.Item).toEqual(['Tile', 'Grout', 'Edge']);
    expect(root.Body.Empty).toBe('');
    expect(root.Body.Flag).toEqual({ code: 'Y' });
  });

  it('a root with only text returns that text; missing root throws a parse error', () => {
    expect(parseXml('<Ack>OK</Ack>')).toEqual({ Ack: { Ack: 'OK' } });
    expect(() => parseXml('just text')).toThrow('XML parse error: No root element found');
    expect(() => parseXml('')).toThrow(/XML parse error/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-5: the root element\'s children sit directly under the root key (as hdLeadCreate reads them)', () => {
    const xml = '<MI_LeadCreateSAM_oa_OB><Header><LeadID>H-1</LeadID></Header><Body><Lead><HDLeadID>L-77</HDLeadID><CustomerFirstName>Test</CustomerFirstName></Lead></Body></MI_LeadCreateSAM_oa_OB>';
    const parsed = parseXml(xml);
    // Same navigation as base44/functions/hdLeadCreate/entry.ts:92-95.
    const root = parsed.MI_LeadCreateSAM_oa_OB || parsed.LeadCreate || parsed;
    const body = root.Body || root.body || root;
    const lead = body.Lead || body.lead || body;
    expect(safeGet(lead, 'HDLeadID')).toBe('L-77');
  });

  it('pins today: the root key is nested twice, so that navigation finds no lead id at all', () => {
    const parsed = parseXml('<MI_LeadCreateSAM_oa_OB><Body><Lead><HDLeadID>L-77</HDLeadID></Lead></Body></MI_LeadCreateSAM_oa_OB>');
    expect(Object.keys(parsed.MI_LeadCreateSAM_oa_OB)).toEqual(['MI_LeadCreateSAM_oa_OB']);
    const root = parsed.MI_LeadCreateSAM_oa_OB;
    const body = root.Body || root;
    const lead = body.Lead || body;
    expect(safeGet(lead, 'HDLeadID')).toBe('');
    expect(safeGet(parsed, 'MI_LeadCreateSAM_oa_OB', 'MI_LeadCreateSAM_oa_OB', 'Body', 'Lead', 'HDLeadID')).toBe('L-77');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-4: "&amp;lt;" decodes to the literal text "&lt;", not "<"', () => {
    expect(parseXml('<A><B>5 &amp;lt; 6</B></A>').A.A.B).toBe('5 &lt; 6');
  });
});

describe('hdXmlUtils — buildXml and acknowledgements', () => {
  it('builds nested objects and arrays, skipping null/undefined and escaping text', () => {
    const xml = buildXml({ Order: { Id: 'O-1', Note: 'A & B <c> "d" \'e\'', Skip: null, Gone: undefined, Line: [{ Sku: '100' }, { Sku: '200' }], Tag: ['x', 'y'] } }, 'Root');
    expect(xml.split('\n')[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<Order>');
    expect(xml).toContain('<Id>O-1</Id>');
    expect(xml).toContain('<Note>A &amp; B &lt;c&gt; &quot;d&quot; &apos;e&apos;</Note>');
    expect(xml).not.toContain('Skip');
    expect(xml).not.toContain('Gone');
    expect(xml.match(/<Line>/g)).toHaveLength(2);
    expect(xml).toContain('<Sku>200</Sku>');
    expect(xml).toContain('<Tag>x</Tag>');
    expect(xml.match(/<\?xml/g)).toHaveLength(1);
  });

  it('round-trips through parseXml', () => {
    const xml = buildXml({ Root: { Lead: { Id: 'L-9', Name: 'Tom & Jerry' } } }, 'Root');
    expect(parseXml(xml).Root.Root.Lead).toEqual({ Id: 'L-9', Name: 'Tom & Jerry' });
  });

  it('acknowledgements carry status, ids and an escaped message', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    const lead = buildLeadAck('L<1>', 'Success', 'ok & done', 'C-9');
    expect(lead).toContain('<HDLeadID>L&lt;1&gt;</HDLeadID>');
    expect(lead).toContain('<CompassLeadID>C-9</CompassLeadID>');
    expect(lead).toContain('<Message>ok &amp; done</Message>');
    expect(lead).toContain('<AckTimestamp>2026-11-21T12:00:00.000Z</AckTimestamp>');
    expect(parseXml(lead).MI_LeadCreateSAM_oa_OB_ACK.MI_LeadCreateSAM_oa_OB_ACK.Header.Status).toBe('Success');
    expect(parseXml(buildLeadAck('L', 'Failure', 'x')).MI_LeadCreateSAM_oa_OB_ACK.MI_LeadCreateSAM_oa_OB_ACK.Body.CompassLeadID).toBe('');
    expect(parseXml(buildStatusAck('L-2', 'Failure', 'bad')).MI_LeadStatusSAM_oa_OB_ACK.MI_LeadStatusSAM_oa_OB_ACK.Body).toEqual({ HDLeadID: 'L-2', Message: 'bad' });
    expect(parseXml(buildSfiAck('O-7', 'Success', 'ok')).MI_SFIOrderCreateStatus_oa_OB_ACK.MI_SFIOrderCreateStatus_oa_OB_ACK.Body).toEqual({ HDOrderID: 'O-7', Message: 'ok' });
    expect(parseXml(buildSurveyAck('Success', 12, 'done')).MI_SurveyQuestionnaireSAM_oa_OB_ACK.MI_SurveyQuestionnaireSAM_oa_OB_ACK.Body).toEqual({ ProcessedCount: '12', Message: 'done' });
    const err = parseXml(buildErrorAck('MI_X', 'Oops <b>'));
    expect(err.IntegrationError.IntegrationError.Header).toMatchObject({ InterfaceName: 'MI_X', Status: 'Failure' });
    expect(err.IntegrationError.IntegrationError.Body.Message).toBe('Oops <b>');
  });
});

describe('hdXmlUtils — request helpers', () => {
  const req = (headers) => new Request('https://example.test/hd', { headers });

  it('validateApiKey: refuses when the server key is unset, accepts Bearer or bare key, rejects wrong/missing', () => {
    const keys = {};
    const prev = globalThis.Deno;
    globalThis.Deno = { env: { get: (k) => keys[k] } };
    try {
      expect(validateApiKey(req({ Authorization: 'Bearer abc' }))).toEqual({ ok: false, error: 'Server misconfiguration: API key not set' });
      keys.HD_API_Key = 'abc'; // legacy spelling is honoured
      expect(validateApiKey(req({ Authorization: 'Bearer abc' }))).toEqual({ ok: true });
      expect(validateApiKey(req({ Authorization: 'abc' }))).toEqual({ ok: true });
      expect(validateApiKey(req({ Authorization: 'Bearer abd' }))).toEqual({ ok: false, error: 'Unauthorized: invalid API key' });
      expect(validateApiKey(req({}))).toEqual({ ok: false, error: 'Unauthorized: invalid API key' });
      keys.HD_API_KEY = 'new';
      expect(validateApiKey(req({ Authorization: 'Bearer abc' })).ok).toBe(false);
      expect(validateApiKey(req({ Authorization: 'Bearer new' })).ok).toBe(true);
    } finally {
      if (prev === undefined) delete globalThis.Deno; else globalThis.Deno = prev;
    }
  });

  it('checkRateLimit allows 60 requests a minute per IP, then refuses until the window resets', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    const ip = `10.0.0.${Math.floor(Math.random() * 200)}-g3`;
    for (let i = 0; i < 60; i++) expect(checkRateLimit(ip).ok).toBe(true);
    expect(checkRateLimit(ip)).toEqual({ ok: false, error: 'Rate limit exceeded: 60 requests/minute' });
    expect(checkRateLimit(`${ip}-other`).ok).toBe(true);
    vi.setSystemTime(new Date('2026-11-21T12:01:00.001Z'));
    expect(checkRateLimit(ip).ok).toBe(true);
  });

  it('source IP, idempotency key and safeGet', () => {
    expect(getSourceIp(req({ 'x-forwarded-for': ' 1.2.3.4 , 5.6.7.8' }))).toBe('1.2.3.4');
    expect(getSourceIp(req({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9');
    expect(getSourceIp(req({}))).toBe('unknown');
    expect(getIdempotencyKey(req({ 'Idempotency-Key': 'k1', 'X-Idempotency-Key': 'k2' }), 'fb')).toBe('k1');
    expect(getIdempotencyKey(req({ 'X-Idempotency-Key': 'k2' }), 'fb')).toBe('k2');
    expect(getIdempotencyKey(req({}), 'fb')).toBe('fb');
    const doc = { A: { B: 'text', C: { _text: 'inner', code: 'x' }, N: 5 } };
    expect(safeGet(doc, 'A', 'B')).toBe('text');
    expect(safeGet(doc, 'A', 'C')).toBe('inner');
    expect(safeGet(doc, 'A', 'N')).toBe('5');
    expect(safeGet(doc, 'A', 'B', 'deeper')).toBe('');
    expect(safeGet(doc, 'missing', 'x')).toBe('');
    expect(safeGet(null, 'x')).toBe('');
  });
});

describe('homeDepotPriceLookup — parsePrice / coercePrice', () => {
  it('handles the cases tests/priceLookup.test.js does not', () => {
    expect(parsePrice(35.44)).toBe(35.44);
    expect(parsePrice('$0.99')).toBe(0.99);
    expect(parsePrice('$12,345.00')).toBe(12345);
    expect(coercePrice('')).toBeNull();
    expect(coercePrice(null)).toBeNull();
    expect(coercePrice(NaN)).toBeNull();
    expect(coercePrice(Infinity)).toBeNull();
    expect(coercePrice('$19.97')).toBe(19.97);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-3: a $1,000+ price written without a comma is read in full ("1299.99" -> 1299.99)', () => {
    expect(parsePrice('1299.99')).toBe(1299.99);
  });

  it('pins today: "1299.99" -> 129, "$2500" -> 250, "1000" -> 100', () => {
    expect(parsePrice('1299.99')).toBe(129);
    expect(parsePrice('$2500')).toBe(250);
    expect(parsePrice('1000')).toBe(100);
    expect(coercePrice('1299.99')).toBe(129);
  });
});

describe('homeDepotPriceLookup — lookupPrice', () => {
  const llm = (answers) => {
    const calls = [];
    return { calls, fn: (args) => { calls.push(args.model); const a = answers[args.model]; return typeof a === 'function' ? a() : a; } };
  };

  it('no query -> not found without any read', async () => {
    const env = createFakeBase44();
    expect(await lookupPrice(env.client, '')).toEqual({ sku: '', product_name: null, price: null, unit_price: null, product_url: null, not_found: true });
    expect(env.log).toHaveLength(0);
  });

  it('a fresh cached price (under 7 days, > $0) is returned without a live lookup; the key is trimmed and upper-cased', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    const env = createFakeBase44({ data: { MaterialPriceCache: [
      { sku: 'ABC-1', unit_price: 12.5, product_name: 'Thinset', product_url: 'https://www.homedepot.ca/p/1', fetched_at: '2026-11-15T12:00:00Z' },
    ] } });
    activate(env);
    const r = await lookupPrice(env.client, '  abc-1 ');
    expect(r).toEqual({ sku: 'ABC-1', product_name: 'Thinset', price: '$12.50', unit_price: 12.5, product_url: 'https://www.homedepot.ca/p/1', not_found: false, cached: true });
    expect(env.fetchCalls()).toHaveLength(0);
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(0);
  });

  it('a stale or $0 cache entry is ignored; flash model miss -> pro model hit; the cache row is updated', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { calls, fn } = llm({
      gemini_3_flash: { found: false },
      gemini_3_1_pro: { found: true, product_name: 'Grout 10lb', unit_price: 24.98, product_url: 'https://www.homedepot.ca/p/2' },
    });
    const env = createFakeBase44({ data: { MaterialPriceCache: [{ id: 'c1', sku: 'G-10', unit_price: 20, fetched_at: '2020-01-01T00:00:00Z' }] }, integrations: { InvokeLLM: fn } });
    activate(env);
    const r = await lookupPrice(env.client, 'g-10');
    expect(calls).toEqual(['gemini_3_flash', 'gemini_3_1_pro']);
    expect(r).toEqual({ sku: 'g-10', product_name: 'Grout 10lb', price: '$24.98', unit_price: 24.98, product_url: 'https://www.homedepot.ca/p/2', not_found: false });
    const cache = env.records('MaterialPriceCache');
    expect(cache).toHaveLength(1);
    expect(cache[0]).toMatchObject({ id: 'c1', sku: 'G-10', unit_price: 24.98, product_name: 'Grout 10lb' });
    // The direct scrape was attempted first against homedepot.ca.
    expect(env.fetchCalls()[0].url).toBe('https://www.homedepot.ca/s/g-10');
  });

  it('both models miss -> not found (null price), nothing cached', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { fn } = llm({ gemini_3_flash: { data: { found: false, product_name: 'Maybe' } }, gemini_3_1_pro: { found: true, unit_price: null } });
    const env = createFakeBase44({ integrations: { InvokeLLM: fn } });
    activate(env);
    const r = await lookupPrice(env.client, 'NOPE', { useCache: true });
    expect(r).toMatchObject({ product_name: 'Maybe', price: null, unit_price: null, not_found: true });
    expect(env.records('MaterialPriceCache')).toHaveLength(0);
  });

  it('a price string from the model is parsed; a new cache row is created', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { fn } = llm({ gemini_3_flash: { found: true, unit_price: '$45.10', product_name: 'Screws' } });
    const env = createFakeBase44({ integrations: { InvokeLLM: fn } });
    activate(env);
    const r = await lookupPrice(env.client, 'scr-1');
    expect(r.unit_price).toBe(45.1);
    expect(r.price).toBe('$45.10');
    expect(env.records('MaterialPriceCache')[0]).toMatchObject({ sku: 'SCR-1', unit_price: 45.1, product_name: 'Screws', product_url: '' });
  });

  it('useCache:false neither reads nor writes the cache', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { fn } = llm({ gemini_3_flash: { found: true, unit_price: 3 } });
    const env = createFakeBase44({ integrations: { InvokeLLM: fn } });
    activate(env);
    await lookupPrice(env.client, 'X', { useCache: false });
    expect(env.calls((e) => e.type === 'entity')).toHaveLength(0);
  });

  it('the direct scrape wins when the product page carries a title and price', async () => {
    const env = createFakeBase44();
    activate(env);
    env.onFetch(/homedepot\.ca\/s\//, () => ({ body: JSON.stringify({ 'a[data-content-id="product"]': { attr: { href: '/product/tile-123' } } }) }));
    env.onFetch(/homedepot\.ca\/product\//, () => ({ body: JSON.stringify({
      'h1[data-testid="product-title"]': { text: ' Porcelain Tile ' },
      '[data-testid="product-price"]': { text: '$3.49/sq. ft.' },
    }) }));
    const r = await lookupPrice(env.client, 'tile-123', { useCache: false });
    expect(r).toEqual({ sku: 'tile-123', product_name: 'Porcelain Tile', price: '$3.49/sq. ft.', unit_price: 3.49, product_url: 'https://www.homedepot.ca/product/tile-123', not_found: false });
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(0);
  });

  it('the scrape falls back to a generic product link and the ld+json offer price', async () => {
    const env = createFakeBase44();
    activate(env);
    env.onFetch(/homedepot\.ca\/s\//, () => ({ body: JSON.stringify({ 'a[data-content-id="product"]': { n: 0 }, 'a[href*="/product/"]': { attr: { href: '/product/p9' } } }) }));
    env.onFetch(/homedepot\.ca\/product\//, () => ({ body: JSON.stringify({
      'h1[data-testid="product-title"]': { n: 0 },
      h1: { text: 'Mixer' },
      'script[type="application/ld+json"]': { each: ['not json', JSON.stringify([{ offers: { price: '149.00' } }])] },
    }) }));
    const r = await lookupPrice(env.client, 'p9', { useCache: false });
    expect(r).toMatchObject({ product_name: 'Mixer', price: '149.00', unit_price: 149, not_found: false });
  });

  it('a blocked scrape (403) falls back to the model', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { calls, fn } = llm({ gemini_3_flash: { found: true, unit_price: 9.99 } });
    const env = createFakeBase44({ integrations: { InvokeLLM: fn } });
    activate(env);
    env.onFetch(/homedepot\.ca/, () => ({ status: 403, body: 'Access Denied' }));
    const r = await lookupPrice(env.client, 'Z', { useCache: false });
    expect(calls).toEqual(['gemini_3_flash']);
    expect(r.unit_price).toBe(9.99);
  });

  it('gives up with "not found" when the lookup outlasts its time limit', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = createFakeBase44({ integrations: { InvokeLLM: () => new Promise(() => {}) } });
    activate(env);
    const r = await lookupPrice(env.client, 'SLOW', { timeoutMs: 20, useCache: false });
    expect(r).toEqual({ sku: 'SLOW', product_name: null, price: null, unit_price: null, product_url: null, not_found: true });
  });

  it('cache read and write failures are not fatal', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = createFakeBase44({ integrations: { InvokeLLM: { found: true, unit_price: 5 } } });
    activate(env);
    const client = { asServiceRole: {
      entities: { MaterialPriceCache: { filter: async () => { throw new Error('down'); } } },
      integrations: env.client.asServiceRole.integrations,
    } };
    const r = await lookupPrice(client, 'Q');
    expect(r.unit_price).toBe(5);
  });
});
