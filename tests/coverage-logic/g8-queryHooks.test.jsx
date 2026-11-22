// @vitest-environment jsdom
/**
 * Modules covered: src/lib/usePersonalMaterials.js, useQASettings.js,
 * useQuoteEngagement.js, useReadOnlyMode.js, useScopeCardContractors.js,
 * useScopedQuoteReports.js, useServiceCatalog.js,
 * useServiceDescriptionPreferences.js, useSubcontractorFinance.js,
 * useTradeInstallerPricing.js
 *
 * Finding IDs: S17 (read-only mode is browser-only — confirmed here that the
 * browser flag also FAILS OPEN when the status check errors).
 *
 * Plain English: data hooks the screens use. Each is exercised against a fake
 * Base44 client: what it asks the server for, and how it turns the answer into
 * what the screen shows — engagement counts per quote, subcontractor money
 * owed (contracted − paid, never below $0), the Quebec→Ontario catalog
 * fallback, chunking of report reads into 100-id requests, and so on.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { makeQueryClient, wrapperFor } from './g8-helpers.jsx';

const mocks = vi.hoisted(() => {
  const entity = () => ({ filter: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn() });
  return {
    base44: {
      entities: new Proxy({}, { get(t, k) { if (!t[k]) t[k] = entity(); return t[k]; } }),
      functions: { invoke: vi.fn() },
      auth: { updateMe: vi.fn() },
    },
    auth: { user: null },
  };
});
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth }));

import { usePersonalMaterials } from '@/lib/usePersonalMaterials';
import { useQASettings } from '@/lib/useQASettings';
import useQuoteEngagement from '@/lib/useQuoteEngagement';
import { useReadOnlyMode } from '@/lib/useReadOnlyMode';
import { isReadOnly, setReadOnlyState } from '@/lib/readOnlyModeState';
import useScopeCardContractors from '@/lib/useScopeCardContractors';
import { useScopedQuoteReports, quoteReportsQueryKey, REPORT_CHUNK_SIZE, REPORT_FIELDS } from '@/lib/useScopedQuoteReports';
import { useServiceCatalog } from '@/lib/useServiceCatalog';
import { useServiceDescriptionPreferences, serviceKeyFor } from '@/lib/useServiceDescriptionPreferences';
import useSubcontractorFinance from '@/lib/useSubcontractorFinance';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import { APP_VERSION } from '@/lib/appVersion';
import { DEFAULT_MODULES } from '@/lib/qaConfig';

const E = mocks.base44.entities;
let qc;
const render = (fn) => renderHook(fn, { wrapper: wrapperFor(qc) });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  qc = makeQueryClient();
  mocks.auth.user = { email: 'rep@example.test', full_name: 'Rep One' };
  setReadOnlyState(false);
});

describe('usePersonalMaterials', () => {
  it('reads only the signed-in user\'s rows and maps them to the catalog shape', async () => {
    E.PersonalMaterial.filter.mockResolvedValue([
      { id: 'm1', name: 'Grout', unit_price: '12.5' },
      { id: 'm2', name: 'Thinset', sku: '100', description: 'bag', store: 'HD', unit_price: 'abc' },
    ]);
    const { result } = render(() => usePersonalMaterials());
    await waitFor(() => expect(result.current.personalMaterials).toHaveLength(2));
    expect(E.PersonalMaterial.filter).toHaveBeenCalledWith({ user_email: 'rep@example.test' });
    expect(result.current.personalMaterials).toEqual([
      { id: 'm1', name: 'Grout', sku: '', description: '', store: '', unit_price: 12.5, personal: true },
      { id: 'm2', name: 'Thinset', sku: '100', description: 'bag', store: 'HD', unit_price: 0, personal: true },
    ]);
  });

  it('saving an existing name (case-insensitive) updates it; a new name creates it and is listed first', async () => {
    E.PersonalMaterial.filter.mockResolvedValue([{ id: 'm1', name: 'Grout', unit_price: 10 }]);
    E.PersonalMaterial.update.mockImplementation(async (id, p) => ({ id, ...p }));
    E.PersonalMaterial.create.mockImplementation(async (p) => ({ id: 'm9', ...p }));
    const { result } = render(() => usePersonalMaterials());
    await waitFor(() => expect(result.current.personalMaterials).toHaveLength(1));

    let saved;
    await act(async () => { saved = await result.current.savePersonalMaterial({ name: '  grout ', sku: ' 77 ', unit_price: '11.25' }); });
    expect(E.PersonalMaterial.update).toHaveBeenCalledWith('m1', { user_email: 'rep@example.test', name: 'grout', sku: '77', unit_price: 11.25 });
    expect(saved).toMatchObject({ id: 'm1', unit_price: 11.25, personal: true });

    await act(async () => { await result.current.savePersonalMaterial({ name: 'Caulk', unit_price: 4 }); });
    expect(E.PersonalMaterial.create).toHaveBeenCalledWith({ user_email: 'rep@example.test', name: 'Caulk', sku: '', unit_price: 4 });
    expect(result.current.personalMaterials.map((m) => m.name)).toEqual(['Caulk', 'grout']);
  });

  it('a blank name or no signed-in user saves nothing', async () => {
    E.PersonalMaterial.filter.mockResolvedValue([]);
    const { result } = render(() => usePersonalMaterials());
    await act(async () => { expect(await result.current.savePersonalMaterial({ name: '   ' })).toBe(null); });
    mocks.auth.user = null;
    const r2 = render(() => usePersonalMaterials());
    await act(async () => { expect(await r2.result.current.savePersonalMaterial({ name: 'X' })).toBe(null); });
    expect(E.PersonalMaterial.create).not.toHaveBeenCalled();
  });
});

describe('useQASettings', () => {
  it('no record: every value falls back to a usable default', async () => {
    E.QASettings.list.mockResolvedValue({ items: [] });
    const { result } = render(() => useQASettings());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.record).toBe(null);
    expect(result.current.release).toBe(APP_VERSION);
    expect(result.current.appVersion).toBe(APP_VERSION);
    expect(result.current.modules).toBe(DEFAULT_MODULES);
    expect(result.current.releases).toEqual([APP_VERSION]);
    expect(result.current.defaultEnvironment).toBe('Staging');
    expect(result.current.itManagerEmails).toEqual([]);
  });

  it('a saved record overrides the defaults; empty module list still falls back', async () => {
    E.QASettings.list.mockResolvedValue([{ release: '2.1', app_version: '2.1.3', modules: [], releases: [], default_environment: 'Prod', it_manager_emails: ['it@x.test'] }]);
    const { result } = render(() => useQASettings());
    await waitFor(() => expect(result.current.record).not.toBe(null));
    expect(E.QASettings.list).toHaveBeenCalledWith('-created_date', 1);
    expect(result.current).toMatchObject({ release: '2.1', appVersion: '2.1.3', releases: ['2.1'], defaultEnvironment: 'Prod', itManagerEmails: ['it@x.test'] });
    expect(result.current.modules).toBe(DEFAULT_MODULES);
  });
});

describe('useQuoteEngagement', () => {
  it('counts quote views and contract opens per quote and keeps the latest view time', async () => {
    E.QuoteView.filter.mockResolvedValue({ items: [
      { quote_id: 'q1', view_type: 'quote', view_start: '2026-11-01T10:00:00Z' },
      { quote_id: 'q1', view_type: 'contract', view_start: '2026-11-03T09:00:00Z' },
      { quote_id: 'q1', view_type: 'quote', view_start: '2026-11-02T09:00:00Z' },
      { quote_id: 'q2', view_type: 'quote' },
    ] });
    const { result } = render(() => useQuoteEngagement(['q2', null, 'q1']));
    await waitFor(() => expect(result.current.q1).toBeDefined());
    expect(E.QuoteView.filter).toHaveBeenCalledWith({ quote_id: { $in: ['q2', 'q1'] } }, { sort: '-view_start', limit: 3000 });
    expect(result.current.q1).toEqual({ quoteViews: 2, contractOpens: 1, lastViewed: '2026-11-03T09:00:00Z' });
    expect(result.current.q2).toEqual({ quoteViews: 1, contractOpens: 0, lastViewed: null });
  });

  it('no ids: no request, empty map', async () => {
    const { result } = render(() => useQuoteEngagement([]));
    expect(result.current).toEqual({});
    expect(E.QuoteView.filter).not.toHaveBeenCalled();
  });
});

describe('useReadOnlyMode (S17)', () => {
  it('an active state from the server sets the module flag that blocks writes', async () => {
    mocks.base44.functions.invoke.mockResolvedValue({ data: { state: { active: true, reason: 'restore' } } });
    const { result } = render(() => useReadOnlyMode());
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(result.current.reason).toBe('restore');
    expect(isReadOnly()).toBe(true);
  });

  it('S17 confirmed: when the status check errors, the browser treats the system as WRITABLE (fails open)', async () => {
    setReadOnlyState(true);
    mocks.base44.functions.invoke.mockRejectedValue(new Error('500'));
    const { result } = render(() => useReadOnlyMode());
    await waitFor(() => expect(isReadOnly()).toBe(false));
    expect(result.current).toEqual({ active: false });
  });
});

describe('useScopeCardContractors', () => {
  it('merges service and scope line items, dropping blank contractor names', async () => {
    E.ServiceLineItem.filter.mockResolvedValue([
      { assigned_contractor_trade: 'Plumbing', assigned_contractor_name: 'Pipe Co' },
      { assigned_contractor_trade: 'Labour', assigned_contractor_name: '   ' },
    ]);
    E.ScopeLineItem.filter.mockRejectedValue(new Error('no scope entity'));
    const { result } = render(() => useScopeCardContractors('q1'));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current).toEqual([{ trade: 'Plumbing', name: 'Pipe Co' }]);

    E.ScopeLineItem.filter.mockResolvedValue([{ trade: 'Electrical', assigned_contractor_name: 'Spark Ltd' }]);
    const r2 = render(() => useScopeCardContractors('q2'));
    await waitFor(() => expect(r2.result.current).toHaveLength(2));
    expect(r2.result.current[1]).toEqual({ trade: 'Electrical', name: 'Spark Ltd' });
  });

  it('no quote id: no request', () => {
    const { result } = render(() => useScopeCardContractors(null));
    expect(result.current).toEqual([]);
    expect(E.ServiceLineItem.filter).not.toHaveBeenCalled();
  });
});

describe('useScopedQuoteReports', () => {
  it('reads de-duplicated, sorted ids in chunks of 100 with the narrowed field list', async () => {
    expect(REPORT_CHUNK_SIZE).toBe(100);
    expect(REPORT_FIELDS).toContain('payment_3_verified');
    expect(quoteReportsQueryKey(['a', 'b'])).toEqual(['quote-reports-scoped', 'a,b']);
    E.QuoteReport.filter.mockImplementation(async (filter) => ({ items: filter.quote_id.$in.map((id) => ({ id: `r-${id}`, quote_id: id })) }));
    const ids = Array.from({ length: 205 }, (_, i) => `q${String(i).padStart(3, '0')}`);
    const { result } = render(() => useScopedQuoteReports([...ids, ids[0], null], true));
    await waitFor(() => expect(result.current).toHaveLength(205));
    expect(E.QuoteReport.filter).toHaveBeenCalledTimes(3);
    const sizes = E.QuoteReport.filter.mock.calls.map((c) => c[0].quote_id.$in.length).sort((a, b) => a - b);
    expect(sizes).toEqual([5, 100, 100]);
    expect(E.QuoteReport.filter.mock.calls[0][1].fields).toBe(REPORT_FIELDS);
  });

  it('disabled: no requests and no rows', () => {
    const { result } = render(() => useScopedQuoteReports(['q1'], false));
    expect(result.current).toEqual([]);
    expect(E.QuoteReport.filter).not.toHaveBeenCalled();
  });
});

describe('useServiceCatalog', () => {
  const rows = [
    { id: '1', title: 'Plumbing', line_item: 'Toilet install', renovation_type: 'Bathroom', region: 'Ontario', unit_price: 300 },
    { id: '2', title: 'Demolition', line_item: 'Demo tub', renovation_type: 'Bathroom', region: 'Ontario' },
    { id: '3', title: 'Electrical', line_item: 'Pot light', renovation_type: 'All', region: 'Alberta', unit_price: 90 },
    { id: '4', title: 'Mystery Trade', line_item: 'Thing', renovation_type: 'Bathroom', region: 'all' },
  ];

  it('merges list + reno filter by id, normalises rows, orders types by construction order, adds Custom', async () => {
    E.Services.list.mockResolvedValue(rows.slice(0, 3));
    E.Services.filter.mockResolvedValue([{ ...rows[0], unit_price: 310 }, rows[3]]);
    const { result } = render(() => useServiceCatalog('Bathroom', 'GTA'));
    await waitFor(() => expect(result.current.catalog).toHaveLength(4));
    expect(E.Services.filter).toHaveBeenCalledWith({ renovation_type: 'Bathroom' });
    expect(result.current.catalog.find((c) => c.id === '1').unit_price).toBe(310);
    expect(result.current.catalog.find((c) => c.id === '2')).toMatchObject({ unit_price: 0, description: '' });
    // GTA → Ontario pricing region; the Alberta row is excluded.
    // 'Custom' is itself in CONSTRUCTION_ORDER, so it sorts before unknown types.
    expect(result.current.serviceTypes).toEqual(['Demolition', 'Plumbing', 'Custom', 'Mystery Trade']);
    expect(result.current.lineItemsFor('Plumbing').map((c) => c.line_item)).toEqual(['Toilet install']);
    expect(result.current.lineItemsFor('Electrical')).toEqual([]);
  });

  it('Quebec has no own catalog: Ontario services are offered to a Montreal quote', async () => {
    E.Services.list.mockResolvedValue(rows.slice(0, 3));
    E.Services.filter.mockResolvedValue([]);
    const { result } = render(() => useServiceCatalog('Bathroom', 'Montréal'));
    await waitFor(() => expect(result.current.catalog).toHaveLength(3));
    expect(result.current.serviceTypes).toEqual(['Demolition', 'Plumbing', 'Custom']);
  });

  it('when no row matches the renovation type, region-matching types of any reno are offered', async () => {
    E.Services.list.mockResolvedValue([rows[2]].map((r) => ({ ...r, renovation_type: 'Basement' })));
    E.Services.filter.mockResolvedValue([]);
    const { result } = render(() => useServiceCatalog('Kitchen', 'Calgary'));
    await waitFor(() => expect(result.current.catalog).toHaveLength(1));
    expect(result.current.serviceTypes).toEqual(['Electrical', 'Custom']);
  });
});

describe('useServiceDescriptionPreferences / serviceKeyFor', () => {
  it('serviceKeyFor prefers the service number, else line item|reno|region', () => {
    expect(serviceKeyFor({ service_number: ' 42 ', line_item: 'x' })).toBe('sn:42');
    expect(serviceKeyFor({ line_item_name: ' Toilet Install ', renovation_type: 'Bathroom', region: 'Ontario' })).toBe('li:toilet install|Bathroom|Ontario');
    expect(serviceKeyFor({ name: 'Fan' })).toBe('li:fan||');
    expect(serviceKeyFor(null)).toBe('li:||');
  });

  it('reads only the user\'s own preferences and maps key → description', async () => {
    E.ServiceDescriptionPreference.filter.mockResolvedValue([
      { service_key: 'sn:1', description: 'My wording' },
      { service_key: 'sn:2' },
      { description: 'orphan' },
    ]);
    const { result } = render(() => useServiceDescriptionPreferences());
    await waitFor(() => expect(Object.keys(result.current.preferences)).toHaveLength(2));
    expect(E.ServiceDescriptionPreference.filter).toHaveBeenCalledWith({ user_email: 'rep@example.test' });
    expect(result.current.preferences).toEqual({ 'sn:1': 'My wording', 'sn:2': '' });
    const inv = vi.spyOn(qc, 'invalidateQueries');
    result.current.refresh();
    expect(inv).toHaveBeenCalledWith({ queryKey: ['serviceDescriptionPreferences'] });
  });
});

describe('useSubcontractorFinance', () => {
  const payload = { rows: [
    { name: 'Pipe Co', trade: 'Plumbing', jobs: [
      { quoteId: 'q1', quoteNumber: 'Q-1', amount: '1000.50', paid: 400, tradeBreakdown: [{ trade: 'Plumbing', amount: 1000.5 }] },
      { quoteId: 'q2', quoteNumber: 'Q-2', amount: 500, paid: 700, tradeBreakdown: [{ trade: 'Plumbing', amount: 300 }, { trade: "HVAC", amount: 200 }] },
    ] },
    { name: 'Idle Ltd', isActive: false, jobs: [] },
    { name: 'Spark', trade: 'Electrical', jobs: [{ quoteId: 'q3', amount: 2000, paid: 0, trade: 'Electrical' }] },
  ] };

  it('sums contracted/paid per sub, floors each balance at $0, sorts by balance owing', async () => {
    mocks.base44.functions.invoke.mockResolvedValue({ data: payload });
    const { result } = render(() => useSubcontractorFinance(null));
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(mocks.base44.functions.invoke).toHaveBeenCalledWith('getSubcontractorPayables', {});
    const [spark, pipe] = result.current.rows;
    expect(spark).toMatchObject({ name: 'Spark', contracted: 2000, paid: 0, balance: 2000, jobCount: 1, isActive: true });
    expect(pipe).toMatchObject({ contracted: 1500.5, paid: 1100, balance: 400.5, trades: { Plumbing: 1300.5, HVAC: 200 } });
    expect(pipe.jobRows[1]).toMatchObject({ quoteId: 'q2', trade: 'Plumbing, HVAC', contracted: 500, paid: 700, balance: 0 });
    expect(result.current.totals).toEqual({ contracted: 3500.5, paid: 1100, balance: 2400.5, count: 2, owingCount: 2 });
  });

  it('only jobs inside the page filter count', async () => {
    mocks.base44.functions.invoke.mockResolvedValue({ data: payload });
    const { result } = render(() => useSubcontractorFinance(new Set(['q2'])));
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(result.current.rows[0]).toMatchObject({ name: 'Pipe Co', contracted: 500, paid: 700, balance: 0 });
    expect(result.current.totals.owingCount).toBe(0);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: overpayment on one job is not netted against another', () => {
    it('Pipe Co is owed $600.50 on Q-1 and overpaid $200 on Q-2: row balance is 400.50, but the job lines add to 600.50', async () => {
      mocks.base44.functions.invoke.mockResolvedValue({ data: payload });
      const { result } = render(() => useSubcontractorFinance(null));
      await waitFor(() => expect(result.current.rows).toHaveLength(2));
      const pipe = result.current.rows[1];
      expect(pipe.balance).toBe(400.5);
      expect(pipe.jobRows.reduce((s, j) => s + j.balance, 0)).toBe(600.5);
    });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G8-2: a null entry in a job tradeBreakdown is skipped (as the trade sums already do) instead of crashing the hook', async () => {
    mocks.base44.functions.invoke.mockResolvedValue({ data: { rows: [{ name: 'Pipe Co', jobs: [{ quoteId: 'q1', amount: 100, paid: 0, tradeBreakdown: [{ trade: 'Plumbing', amount: 100 }, null] }] }] } });
    // An error boundary keeps today's crash from escaping as an uncaught error.
    const caught = [];
    class Boundary extends React.Component {
      constructor(p) { super(p); this.state = { err: null }; }
      static getDerivedStateFromError(err) { return { err }; }
      componentDidCatch(err) { caught.push(err); }
      render() { return this.state.err ? null : this.props.children; }
    }
    const Inner = wrapperFor(qc);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useSubcontractorFinance(null), {
      wrapper: ({ children }) => <Inner><Boundary>{children}</Boundary></Inner>,
    });
    await waitFor(() => expect(mocks.base44.functions.invoke).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    spy.mockRestore();
    expect(caught).toEqual([]);
    expect(result.current.rows[0].jobRows[0].trade).toBe('Plumbing');
  });

  it('no data yet: empty rows and zero totals', () => {
    mocks.base44.functions.invoke.mockReturnValue(new Promise(() => {}));
    const { result } = render(() => useSubcontractorFinance(null));
    expect(result.current.totals).toEqual({ contracted: 0, paid: 0, balance: 0, count: 0, owingCount: 0 });
  });
});

describe('useTradeInstallerPricing', () => {
  it('maps records by trade; saving updates the existing trade record, otherwise creates one', async () => {
    E.TradeInstallerPricing.filter.mockResolvedValue([{ id: 't1', trade: 'Plumbing', pricing_mode: 'totals_only' }, { id: 'x' }]);
    const { result } = render(() => useTradeInstallerPricing('q1'));
    await waitFor(() => expect(result.current.byTrade.Plumbing).toBeDefined());
    expect(Object.keys(result.current.byTrade)).toEqual(['Plumbing']);
    const user = { email: 'sched@example.test', full_name: 'Sched' };
    const quote = { quote_number: 'Q-9', customer_name: 'Test Customer' };
    await act(async () => { await result.current.saveMode({ quote, trade: 'Plumbing', subcontractorName: 'Pipe Co', pricingOptions: ['no_pricing', 'bogus'], user }); });
    expect(E.TradeInstallerPricing.update).toHaveBeenCalledWith('t1', expect.objectContaining({
      quote_id: 'q1', quote_number: 'Q-9', customer_name: 'Test Customer', trade: 'Plumbing', subcontractor_name: 'Pipe Co',
      pricing_options: ['no_pricing'], pricing_mode: 'no_pricing', set_by_email: 'sched@example.test', set_by_name: 'Sched',
    }));
    await act(async () => { await result.current.saveMode({ trade: 'HVAC', pricingOptions: [] }); });
    expect(E.TradeInstallerPricing.create).toHaveBeenCalledWith(expect.objectContaining({
      trade: 'HVAC', quote_number: '', subcontractor_name: '', pricing_options: ['totals_only', 'line_amounts'], pricing_mode: 'totals_only', set_by_email: '',
    }));
  });

  it('disabled or no quote: no read', () => {
    render(() => useTradeInstallerPricing('q1', { enabled: false }));
    render(() => useTradeInstallerPricing(null));
    expect(E.TradeInstallerPricing.filter).not.toHaveBeenCalled();
  });
});
