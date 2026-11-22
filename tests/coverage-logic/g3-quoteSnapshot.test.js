/**
 * Modules covered: base44/shared/quoteSnapshot.ts (frozen sent versions of a
 * quote for the customer link), base44/shared/catalogFrench.ts (French
 * catalog wording for Quebec / French quotes).
 *
 * Findings: S3/S11 context (public quote links) — the snapshot is what keeps a
 * customer link from showing live edits and internal cost/commission fields.
 *
 * Plain English: when a quote is sent, the customer-facing data is frozen into
 * a numbered version with its own unguessable token. These tests check that
 * commission, markup and approval fields are stripped before freezing, that
 * versions count up 1, 2, 3, that a token for one quote cannot open another
 * quote, and that a Quebec quote prints the reviewed French catalog wording
 * while keeping the English originals for grouping.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  stripInternalFields, QUOTE_INTERNAL_FIELDS, SERVICE_INTERNAL_FIELDS,
  buildPublicQuotePayload, createQuoteSendSnapshot, resolveQuoteSnapshot, latestQuoteSnapshotToken,
} from '../../base44/shared/quoteSnapshot.ts';
import {
  buildCatalogFrenchMap, isFrenchQuote, localizeServicesFr, loadCatalogFrenchMap, localizeQuoteServicesFr,
} from '../../base44/shared/catalogFrench.ts';

afterEach(() => deactivate());

const quoteRow = (over = {}) => ({
  id: 'q1', quote_number: 'Q-1001', customer_name: 'Test Customer', region: 'Ontario', total: 11300,
  subtotal: 10000, commission_amount: 900, commission_percent: 9, materials_markup_pct: 55,
  approval_status: 'approved', trade_contractors: { Tile: 'Sub A' }, pm_checklist: { x: 1 },
  ...over,
});
const seed = (extra = {}) => ({
  Quote: [quoteRow()],
  ServiceLineItem: [
    { id: 's1', quote_id: 'q1', line_item_name: 'Demolition', total_price: 2000, scope_labour_prices: { Labour: 800 }, approved_unit_price: 2000, sort_order: 1 },
  ],
  MaterialLineItem: [{ id: 'm1', quote_id: 'q1', material: 'Tile', unit_price: 4.5, approval_status: 'approved' }],
  ...extra,
});

describe('stripInternalFields', () => {
  it('removes listed keys from objects and arrays, leaves primitives alone', () => {
    expect(stripInternalFields({ a: 1, b: 2, c: 3 }, ['b'])).toEqual({ a: 1, c: 3 });
    expect(stripInternalFields([{ a: 1, b: 2 }, { b: 3 }], ['b'])).toEqual([{ a: 1 }, {}]);
    expect(stripInternalFields(null, ['a'])).toBeNull();
    expect(stripInternalFields('x', ['a'])).toBe('x');
    const src = { a: 1, b: 2 };
    stripInternalFields(src, ['b']);
    expect(src).toEqual({ a: 1, b: 2 }); // does not mutate
  });

  it('covers commission, markup and scheduling fields', () => {
    for (const k of ['commission_amount', 'commission_percent', 'materials_markup_pct', 'trade_contractors', 'pm_checklist', 'consultant_paid']) {
      expect(QUOTE_INTERNAL_FIELDS).toContain(k);
    }
    for (const k of ['scope_labour_prices', 'approved_unit_price', 'assigned_contractor_name']) {
      expect(SERVICE_INTERNAL_FIELDS).toContain(k);
    }
  });
});

describe('buildPublicQuotePayload', () => {
  it('returns null for an unknown quote', async () => {
    const env = createFakeBase44({ data: seed() });
    expect(await buildPublicQuotePayload(env.client, 'nope')).toBeNull();
  });

  it('strips internal quote and line fields, keeps customer-facing ones', async () => {
    const env = createFakeBase44({ data: seed() });
    const p = await buildPublicQuotePayload(env.client, 'q1');
    expect(p.quote).toMatchObject({ quote_number: 'Q-1001', total: 11300, subtotal: 10000 });
    expect(p.quote.commission_amount).toBeUndefined();
    expect(p.quote.materials_markup_pct).toBeUndefined();
    expect(p.quote.approval_status).toBeUndefined();
    expect(p.quote.trade_contractors).toBeUndefined();
    expect(p.services[0]).toMatchObject({ line_item_name: 'Demolition', total_price: 2000 });
    expect(p.services[0].scope_labour_prices).toBeUndefined();
    expect(p.services[0].approved_unit_price).toBeUndefined();
    expect(p.materials[0].approval_status).toBeUndefined();
    expect(p.materials[0].unit_price).toBe(4.5);
    expect(p.sourceQuotes).toEqual([]);
  });

  it('merged quote exposes minimal source-quote info only, skipping missing sources', async () => {
    const env = createFakeBase44({ data: seed({ Quote: [
      quoteRow({ merged_from_quote_ids: ['qa', 'qb', 'missing'] }),
      { id: 'qa', quote_number: 'Q-A', renovation_type: 'Bathroom', total: 5000, commission_amount: 1 },
      { id: 'qb' },
    ] }) });
    const p = await buildPublicQuotePayload(env.client, 'q1');
    expect(p.sourceQuotes).toEqual([
      { id: 'qa', quote_number: 'Q-A', renovation_type: 'Bathroom', total: 5000 },
      { id: 'qb', quote_number: '', renovation_type: '', total: 0 },
    ]);
  });

  it('a French (Quebec) quote prints the catalog French wording; a catalog read failure keeps English', async () => {
    const env = createFakeBase44({ data: seed({
      Quote: [quoteRow({ region: 'Quebec' })],
      Services: [{ service_number: 'S-1', line_item: 'Demolition', line_item_fr: 'Démolition' }],
    }) });
    const p = await buildPublicQuotePayload(env.client, 'q1');
    expect(p.services[0].line_item_name).toBe('Démolition');
    expect(p.services[0].line_item_name_en).toBe('Demolition');

    const failing = createFakeBase44({ data: seed({ Quote: [quoteRow({ region: 'Quebec' })] }), strictEntities: true });
    const orig = failing.client.asServiceRole.entities.Services;
    // Make the catalog read throw: replace filter on a wrapper client.
    const client = { asServiceRole: { entities: new Proxy({}, { get: (_t, name) => name === 'Services'
      ? { filter: async () => { throw new Error('catalog down'); } }
      : failing.client.asServiceRole.entities[name] }) } };
    expect(orig).toBeDefined();
    const p2 = await buildPublicQuotePayload(client, 'q1');
    expect(p2.services[0].line_item_name).toBe('Demolition');
  });
});

describe('createQuoteSendSnapshot / resolveQuoteSnapshot / latestQuoteSnapshotToken', () => {
  it('first send is version 1, the next is version 2, each with its own 32-hex token', async () => {
    const env = createFakeBase44({ data: seed() });
    const user = { email: 'rep@example.test', full_name: 'Test Rep' };
    const v1 = await createQuoteSendSnapshot(env.client, { quoteId: 'q1', user, recipients: ['c@example.test'] });
    const v2 = await createQuoteSendSnapshot(env.client, { quoteId: 'q1', user, channel: 'sms', recipients: 'not-an-array' });
    expect(v1.version_number).toBe(1);
    expect(v2.version_number).toBe(2);
    expect(v1.token).toMatch(/^[0-9a-f]{32}$/);
    expect(v2.token).not.toBe(v1.token);
    expect(v1.total).toBe(11300);
    const rows = env.records('QuoteSendSnapshot').sort((a, b) => a.version_number - b.version_number);
    expect(rows[0]).toMatchObject({ quote_id: 'q1', quote_number: 'Q-1001', customer_name: 'Test Customer', version_number: 1, channel: 'email', recipients: ['c@example.test'], sent_by_email: 'rep@example.test', sent_by_name: 'Test Rep', total: 11300 });
    expect(rows[1]).toMatchObject({ version_number: 2, channel: 'sms', recipients: [] });
    expect(rows[0].payload_uri).toMatch(/^private:\/\/fake\//);
    // The uploaded file is the stripped payload.
    const upload = env.integrationCalls('UploadPrivateFile')[0].args.file;
    const frozen = JSON.parse(await upload.text());
    expect(frozen.quote.commission_amount).toBeUndefined();
    expect(upload.name).toBe(`quote-version-q1-${v1.token}.json`);
    expect(await latestQuoteSnapshotToken(env.client, 'q1')).toBe(v2.token);
  });

  it('hideMaterialPricing is frozen into this version only — the quote record is untouched', async () => {
    const env = createFakeBase44({ data: seed() });
    const r = await createQuoteSendSnapshot(env.client, { quoteId: 'q1', user: null, hideMaterialPricing: true });
    expect(r.payload.quote.hide_material_pricing).toBe(true);
    expect(env.records('Quote')[0].hide_material_pricing).toBeUndefined();
    expect(env.records('QuoteSendSnapshot')[0]).toMatchObject({ sent_by_email: '', sent_by_name: '' });
  });

  it('throws "Quote not found" for an unknown quote', async () => {
    const env = createFakeBase44({ data: seed() });
    await expect(createQuoteSendSnapshot(env.client, { quoteId: 'nope' })).rejects.toThrow('Quote not found');
  });

  it('resolves a token to its frozen payload plus version info; wrong quote id, unknown token or missing file -> null', async () => {
    const env = createFakeBase44({ data: seed({ QuoteSendSnapshot: [
      { quote_id: 'q1', token: 'tok1', version_number: 3, sent_at: '2026-11-01T00:00:00Z', payload_uri: 'private://fake/p1' },
      { quote_id: 'q1', token: 'nofile', version_number: 1 },
    ] }) });
    activate(env);
    env.onFetch(/fake-files\.test\/signed/, () => ({ json: { quote: { id: 'q1', total: 100 }, services: [] } }));
    const r = await resolveQuoteSnapshot(env.client, 'tok1', 'q1');
    expect(r).toEqual({ quote: { id: 'q1', total: 100 }, services: [], version: { token: 'tok1', version_number: 3, sent_at: '2026-11-01T00:00:00Z' } });
    expect(env.integrationCalls('CreateFileSignedUrl')[0].args).toEqual({ file_uri: 'private://fake/p1', expires_in: 300 });
    expect(await resolveQuoteSnapshot(env.client, 'tok1', 'other-quote')).toBeNull();
    expect(await resolveQuoteSnapshot(env.client, 'unknown')).toBeNull();
    expect(await resolveQuoteSnapshot(env.client, 'nofile')).toBeNull();
    // Works without a quote id too.
    expect((await resolveQuoteSnapshot(env.client, 'tok1')).version.version_number).toBe(3);
  });

  it('a failed file download resolves to null instead of throwing', async () => {
    const env = createFakeBase44({ data: { QuoteSendSnapshot: [{ quote_id: 'q1', token: 't', payload_uri: 'private://x' }] } });
    activate(env);
    env.onFetch(/fake-files\.test/, () => ({ status: 403, json: {} }));
    expect(await resolveQuoteSnapshot(env.client, 't')).toBeNull();
    env.onFetch(/fake-files\.test/, () => ({ body: 'not json', headers: { 'content-type': 'text/plain' } }));
    expect(await resolveQuoteSnapshot(env.client, 't')).toBeNull();
  });

  it('latestQuoteSnapshotToken: null when nothing was sent or the read fails; paged shape accepted', async () => {
    const env = createFakeBase44();
    expect(await latestQuoteSnapshotToken(env.client, 'q1')).toBeNull();
    const failing = { asServiceRole: { entities: { QuoteSendSnapshot: { filter: async () => { throw new Error('x'); } } } } };
    expect(await latestQuoteSnapshotToken(failing, 'q1')).toBeNull();
    const paged = { asServiceRole: { entities: { QuoteSendSnapshot: { filter: async () => ({ items: [{ token: 'pp' }] }) } } } };
    expect(await latestQuoteSnapshotToken(paged, 'q1')).toBe('pp');
  });
});

describe('catalogFrench', () => {
  const catalog = [
    { line_item: 'Demolition', line_item_fr: 'Démolition', description: 'Remove tub', description_fr: 'Retirer la baignoire', title: '  ', title_fr: 'X' },
    { line_item: 'Tile', line_item_fr: '' },
    null,
  ];

  it('buildCatalogFrenchMap pairs only fields that have both English and French', () => {
    expect(buildCatalogFrenchMap(catalog)).toEqual({ Demolition: 'Démolition', 'Remove tub': 'Retirer la baignoire' });
    expect(buildCatalogFrenchMap()).toEqual({});
  });

  it('isFrenchQuote: customer_language fr (any case) or a Quebec region', () => {
    expect(isFrenchQuote({ customer_language: 'FR', region: 'Ontario' })).toBe(true);
    expect(isFrenchQuote({ region: 'Quebec' })).toBe(true);
    expect(isFrenchQuote({ region: 'Ontario' })).toBe(false);
    expect(isFrenchQuote(null)).toBe(false);
  });

  it('localizeServicesFr translates known text (trimmed match), keeps unknown text and the English originals', () => {
    const map = buildCatalogFrenchMap(catalog);
    const [s] = localizeServicesFr([{ line_item_name: ' Demolition ', description: 'Remove tub', category: 'Custom', service_type: 'Labour' }], map);
    expect(s).toMatchObject({ line_item_name: 'Démolition', description: 'Retirer la baignoire', category: 'Custom', service_type: 'Labour',
      line_item_name_en: ' Demolition ', category_en: 'Custom', service_type_en: 'Labour' });
    // Already-localized rows keep their existing English originals.
    const [again] = localizeServicesFr([{ ...s }], map);
    expect(again.line_item_name_en).toBe(' Demolition ');
    expect(localizeServicesFr()).toEqual([]);
  });

  it('loadCatalogFrenchMap skips the read when no line has a number or name, otherwise queries by both', async () => {
    const env = createFakeBase44({ data: { Services: [
      { service_number: 'S-9', line_item: 'Paint walls', line_item_fr: 'Peindre les murs' },
      { service_number: 'S-1', line_item: 'Other', line_item_fr: 'Autre' },
    ] } });
    expect(await loadCatalogFrenchMap(env.client, [{}])).toEqual({});
    expect(env.calls((e) => e.type === 'entity')).toHaveLength(0);
    const map = await loadCatalogFrenchMap(env.client, [{ service_number: 'S-9' }, { line_item_name_en: 'Other' }]);
    expect(map).toEqual({ 'Paint walls': 'Peindre les murs', Other: 'Autre' });
  });

  it('localizeQuoteServicesFr leaves an English quote untouched (same array)', async () => {
    const env = createFakeBase44();
    const services = [{ line_item_name: 'Demolition' }];
    expect(await localizeQuoteServicesFr(env.client, { region: 'Ontario' }, services)).toBe(services);
    expect(await localizeQuoteServicesFr(env.client, { region: 'Quebec' }, [])).toEqual([]);
  });
});
