import { describe, it, expect } from 'vitest';
import { teamWork, leadsAtRisk, waitingOnManager, isAway, TEAM_COLUMNS } from '../src/lib/managerWork.js';
import { provinceOf, managerRegions, managerProvinces, inProvinces } from '../src/lib/managerRegions.js';
import { DAY_MS } from '../src/lib/consultantWork.js';

const NOW = new Date('2026-12-14T15:00:00Z').getTime();
const daysAgo = (n) => new Date(NOW - n * DAY_MS).toISOString();
const dateAgo = (n) => daysAgo(n).slice(0, 10);

describe('manager regions', () => {
  it('matches sub-regions by province', () => {
    expect(provinceOf('Kelowna')).toBe('British Columbia');
    expect(provinceOf('BC')).toBe('British Columbia');
    expect(provinceOf('Red Deer')).toBe('Alberta');
    expect(provinceOf('GTA')).toBe('Ontario');
    expect(provinceOf('')).toBe('');
    expect(provinceOf('null')).toBe('');
  });

  it('uses managed_regions, falling back to the comma-separated region', () => {
    expect(managerRegions({ managed_regions: ['Calgary', 'Edmonton', 'British Columbia', 'Alberta'], region: 'British Columbia' }))
      .toEqual(['Calgary', 'Edmonton', 'British Columbia', 'Alberta']);
    expect(managerRegions({ managed_regions: [], region: 'Ontario, Quebec' })).toEqual(['Ontario', 'Quebec']);
    expect([...managerProvinces({ managed_regions: ['Calgary', 'Edmonton', 'British Columbia'] })].sort()).toEqual(['Alberta', 'British Columbia']);
  });

  it('keeps records with no region, and shows everything when no regions are set', () => {
    const west = new Set(['Alberta', 'British Columbia']);
    expect(inProvinces('Kelowna', west)).toBe(true);
    expect(inProvinces('Ontario', west)).toBe(false);
    expect(inProvinces('', west)).toBe(true);
    expect(inProvinces('Ontario', new Set())).toBe(true);
  });
});

describe('teamWork', () => {
  it('runs the consultant rules once and groups the items by consultant', () => {
    const leads = [
      { id: 'A1', status: 'New', assigned_to_email: 'a@x.test', assigned_to_name: 'Ann', created_date: daysAgo(3) }, // new lead, not called
      { id: 'A2', status: 'In Progress', assigned_to_email: 'A@x.test', created_date: daysAgo(20), site_visit_date: dateAgo(5) }, // visit, no quote
      { id: 'B1', status: 'In Progress', assigned_to_email: 'b@x.test', assigned_to_name: 'Bob', created_date: daysAgo(10) },
      { id: 'N1', status: 'New', created_date: daysAgo(4) }, // nobody assigned
    ];
    const quotes = [{ id: 'Q1', lead_id: 'B1', status: 'New', created_date: daysAgo(5), sales_rep_email: 'b@x.test' }]; // written, not sent
    const { rows, items } = teamWork({ leads, quotes, consultants: [{ email: 'c@x.test', full_name: 'Cat' }], now: NOW });
    const byEmail = Object.fromEntries(rows.map((r) => [r.email, r]));
    expect(byEmail['a@x.test'].counts.call).toBe(1);
    expect(byEmail['a@x.test'].counts.write).toBe(1);
    expect(byEmail['a@x.test'].total).toBe(2);
    expect(byEmail['a@x.test'].name).toBe('Ann');
    expect(byEmail['b@x.test'].counts.send).toBe(1);
    expect(byEmail['c@x.test'].total).toBe(0); // listed even with nothing waiting
    expect(rows[0].email).toBe('a@x.test'); // most waiting first
    expect(items.some((i) => i.lead?.id === 'N1')).toBe(true); // still a Do now item, but no consultant row
    expect(rows.some((r) => r.email === '')).toBe(false);
  });

  it('has a column for every kind except customer replies', () => {
    const kinds = TEAM_COLUMNS.flatMap((c) => c.kinds);
    for (const k of ['follow_up', 'new_lead', 'no_contact', 'book_visit', 'visit_no_quote', 'quote_not_sent', 'not_opened']) expect(kinds).toContain(k);
  });
});

describe('leadsAtRisk', () => {
  it('finds unassigned open leads and leads of a consultant who is away', () => {
    const leads = [
      { id: 'L1', status: 'New' },
      { id: 'L2', status: 'Lost' },
      { id: 'L3', status: 'In Progress', assigned_to_email: 'Away@x.test' },
      { id: 'L4', status: 'In Progress', assigned_to_email: 'here@x.test' },
    ];
    const capacity = [
      { rep_email: 'away@x.test', leave_start_date: '2026-12-10', leave_end_date: '2026-12-20' },
      { rep_email: 'here@x.test', leave_start_date: '2026-11-01', leave_end_date: '2026-11-05' },
    ];
    const r = leadsAtRisk({ leads, items: [{ kind: 'new_lead' }, { kind: 'no_contact' }], capacity, day: '2026-12-14' });
    expect(r.unassigned.map((l) => l.id)).toEqual(['L1']);
    expect(r.away.map((x) => x.lead.id)).toEqual(['L3']);
    expect(r.away[0].reason).toBe('on leave');
    const off = leadsAtRisk({ leads, capacity: [{ rep_email: 'here@x.test', is_active: false }], day: '2026-12-14' });
    expect(off.away.map((x) => [x.lead.id, x.reason])).toEqual([['L4', 'switched off in Lead Automation']]);
    expect(r.notCalled).toHaveLength(1);
  });

  it('treats on_leave and inactive as away, and an open-ended leave as still running', () => {
    expect(isAway({ on_leave: true }, '2026-12-14')).toBe(true);
    expect(isAway({ is_active: false }, '2026-12-14')).toBe(true);
    expect(isAway({ leave_start_date: '2026-12-01' }, '2026-12-14')).toBe(true);
    expect(isAway({ leave_start_date: '2026-12-20' }, '2026-12-14')).toBe(false);
    expect(isAway(null, '2026-12-14')).toBe(false);
  });
});

describe('waitingOnManager', () => {
  it('lists every kind of decision oldest first, with custom lines grouped per quote', () => {
    const q2 = { id: 'Q2', quote_number: 'TC-2', customer_name: 'Two' };
    const list = waitingOnManager({
      pendingQuotes: [{ id: 'Q1', approval_requested_at: daysAgo(1) }],
      pendingLines: [
        { id: 'S1', quote_id: 'Q2', line_item_name: 'Niche', created_date: daysAgo(3) },
        { id: 'S2', quote_id: 'Q2', line_item_name: 'Bench', created_date: daysAgo(2) },
      ],
      reopenRequests: [{ id: 'R1', quote_id: 'Q9', quote_number: 'TC-9', customer_name: 'Nine', created_date: daysAgo(5) }],
      soldReviews: [{ id: 'Q3', sold_review_requested_at: daysAgo(0) }],
      quotesById: new Map([['Q2', q2]]),
    });
    expect(list.map((x) => x.kind)).toEqual(['reopen', 'custom_line', 'quote_approval', 'sold_review']);
    expect(list[1].title).toBe('2 custom lines');
    expect(list[1].quote).toBe(q2);
    expect(list[0].quote.quote_number).toBe('TC-9'); // from the request itself
    expect(list[2].to).toBe('/quote-preview/Q1?approve=true');
  });
});
