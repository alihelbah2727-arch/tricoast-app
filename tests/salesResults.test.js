import { describe, it, expect } from 'vitest';
import { periodRange, computeSalesResults, change } from '../src/lib/salesResults.js';
import { jobDate } from '../src/lib/insightsData.js';

const iso = (s) => new Date(s).toISOString();
const range = { from: new Date('2026-12-01T00:00:00'), to: new Date('2026-12-15T00:00:00'), prevFrom: new Date('2026-11-17T00:00:00'), prevTo: new Date('2026-12-01T00:00:00') };

describe('Sales results periods', () => {
  const now = new Date('2026-12-14T15:00:00'); // a Monday
  it('this week starts on Monday and runs to the end of today', () => {
    const r = periodRange('week', now);
    expect(r.from.getDate()).toBe(14); expect(r.to.getDate()).toBe(15);
    expect(r.prevTo.getTime()).toBe(r.from.getTime());
    expect(r.from.getTime() - r.prevFrom.getTime()).toBe(r.to.getTime() - r.from.getTime());
  });
  it('this month and this quarter start on the 1st', () => {
    expect(periodRange('month', now).from.getDate()).toBe(1);
    const q = periodRange('quarter', now); expect(q.from.getMonth()).toBe(9); expect(q.from.getDate()).toBe(1);
  });
  it('last 30 days is 30 days long', () => {
    const r = periodRange('last30', now);
    expect(Math.round((r.to - r.from) / 86400000)).toBe(30);
  });
});

describe('Sales results numbers', () => {
  const leads = [
    { id: 'L1', created_date: iso('2026-12-02T10:00:00'), status: 'Sold', site_visit_date: '2026-12-03', source: 'Home Depot', assigned_to_email: 'a@x', assigned_to_name: 'Rep A', region: 'Ontario' },
    { id: 'L2', created_date: iso('2026-12-05T10:00:00'), status: 'New', source: 'Meta', assigned_to_email: 'b@x', assigned_to_name: 'Rep B', region: 'Ontario' },
    { id: 'L3', created_date: iso('2026-12-06T10:00:00'), status: 'In Progress', site_visit_date: '2026-12-08', source: 'Home Depot', assigned_to_email: 'a@x', region: 'Alberta' },
    { id: 'L0', created_date: iso('2026-11-20T10:00:00'), status: 'In Progress', source: 'Home Depot', assigned_to_email: 'a@x', region: 'Ontario' },
  ];
  const quotes = [
    { id: 'Q1', lead_id: 'L1', status: 'Sold', last_sent_at: iso('2026-12-04T10:00:00'), sold_date: '2026-12-10', subtotal: 20000, total: 22600, sales_rep_email: 'a@x', sales_rep_name: 'Rep A', region: 'Ontario' },
    { id: 'Q2', lead_id: 'L3', status: 'Sent', last_sent_at: iso('2026-12-09T10:00:00'), total: 9000, sales_rep_email: 'a@x', region: 'Alberta' },
    { id: 'Q3', lead_id: 'L1', parent_quote_id: 'Q1', status: 'Sold', sold_date: '2026-12-11', total: 1500, sales_rep_email: 'a@x', region: 'Ontario' },
    { id: 'Q4', lead_id: 'L0', status: 'Sold', last_sent_at: iso('2026-11-25T10:00:00'), customer_signature_date: '2026-11-28', total: 9500, sales_rep_email: 'a@x', region: 'Ontario' },
    { id: 'Q5', lead_id: 'L2', status: 'Sold', sold_date: '2026-12-12', total: 5000, is_deleted: true, sales_rep_email: 'b@x', region: 'Ontario' },
  ];

  it('counts leads in, quotes sent, sold jobs (no add-ons, no deleted) and their value before tax', () => {
    const r = computeSalesResults({ leads, quotes, range });
    expect(r.now).toMatchObject({ leadsIn: 3, quotesSent: 2, sold: 1, soldValue: 20000, closeRate: 0.5, avgJob: 20000 });
  });

  it('the previous period uses the signature date when there is no sale date', () => {
    const r = computeSalesResults({ leads, quotes, range });
    expect(r.before).toMatchObject({ leadsIn: 1, quotesSent: 1, sold: 1, soldValue: 9500, closeRate: 1 });
    expect(jobDate({ customer_signature_date: '2026-11-28', quote_date: '2026-11-01' }).getDate()).toBe(28);
  });

  it('follows the leads of the period through the pipeline', () => {
    const r = computeSalesResults({ leads, quotes, range });
    expect(r.pipeline.map((s) => s.n)).toEqual([3, 2, 2, 2, 2, 1]);
  });

  it('limits everything to the regions in scope, and to one consultant', () => {
    const ont = computeSalesResults({ leads, quotes, range, inScope: (reg) => reg === 'Ontario' });
    expect(ont.now).toMatchObject({ leadsIn: 2, quotesSent: 1, sold: 1 });
    const repB = computeSalesResults({ leads, quotes, range, rep: 'B@x' });
    expect(repB.now).toMatchObject({ leadsIn: 1, quotesSent: 0, sold: 0, closeRate: null, avgJob: null });
  });

  it('builds the consultant and source tables', () => {
    const r = computeSalesResults({ leads, quotes, range });
    const a = r.byConsultant.find((x) => x.email === 'a@x');
    expect(a).toMatchObject({ name: 'Rep A', leadsIn: 2, quotesSent: 2, sold: 1, soldValue: 20000, closeRate: 0.5, daysToClose: 8 });
    expect(r.byConsultant[0].email).toBe('a@x');
    const hd = r.bySource.find((x) => x.key === 'home_depot');
    expect(hd).toMatchObject({ leadsIn: 2, visit: 2, sent: 2, sold: 1, soldRate: 0.5 });
    expect(r.bySource.find((x) => x.key === 'meta')).toMatchObject({ leadsIn: 1, sold: 0 });
  });

  it('change from the previous period', () => {
    expect(change(12, 10)).toBeCloseTo(0.2);
    expect(change(5, 0)).toBe(null);
  });
});

describe('Sales results dates', () => {
  it('a sale date with no time counts on that day here, at the edge of a period', () => {
    const r = { from: new Date('2026-12-10T00:00:00'), to: new Date('2026-12-11T00:00:00'), prevFrom: new Date('2026-12-09T00:00:00'), prevTo: new Date('2026-12-10T00:00:00') };
    const res = computeSalesResults({ leads: [], quotes: [{ id: 'Q', status: 'Sold', sold_date: '2026-12-10', total: 100 }], range: r });
    expect(res.now.sold).toBe(1); expect(res.before.sold).toBe(0);
  });
});

describe('Sales results use the sold jobs the dashboard reads', () => {
  it('counts the given sold jobs (add-ons already folded in) instead of deriving them', () => {
    const r = { from: new Date('2026-12-01T00:00:00'), to: new Date('2026-12-15T00:00:00'), prevFrom: new Date('2026-11-17T00:00:00'), prevTo: new Date('2026-12-01T00:00:00') };
    const soldJobs = [{ id: 'J1', sold_date: '2026-12-01', subtotal: 1000, total: 1130, region: 'GTA', sales_rep_email: 'a@x' }];
    const res = computeSalesResults({ quotes: [], soldJobs, range: r, inScope: (reg) => reg === 'GTA' });
    expect(res.now).toMatchObject({ sold: 1, soldValue: 1000 });
    expect(res.before.sold).toBe(0);
  });
});
