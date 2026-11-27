import { describe, it, expect } from 'vitest';
import {
  detectColumns,
  buildPreview,
  normalizeStatus,
  toDateISO,
  leadNumberKey,
} from '../src/lib/historicalLeadImport.js';
import { conversionRate, changePct, mergeSeries, toSeries, soldFromStatus } from '../src/lib/historicalLeadMetrics.js';

describe('historical lead import', () => {
  it('detects columns by exact and partial header names', () => {
    const { mapping, unmapped } = detectColumns([
      'Lead Number', 'Customer Name (Full)', 'Lead Date', 'Sales Rep', 'Favourite Colour',
    ]);
    expect(mapping.lead_number).toBe(0);
    expect(mapping.customer_name).toBe(1);
    expect(mapping.date_lead_captured).toBe(2);
    expect(mapping.assigned_to_name).toBe(3);
    expect(unmapped).toEqual(['Favourite Colour']);
  });

  it('normalises lead numbers so punctuation and case do not split a lead', () => {
    expect(leadNumberKey('Q-1001')).toBe('Q1001');
    expect(leadNumberKey(' q1001 ')).toBe('Q1001');
    expect(leadNumberKey('')).toBe('');
  });

  it('maps workbook statuses onto the app vocabulary', () => {
    expect(normalizeStatus('Closed Won')).toBe('Sold');
    expect(normalizeStatus('closed lost')).toBe('Lost');
    expect(normalizeStatus('NO SALE')).toBe('No Opportunity');
    expect(normalizeStatus('In Progress')).toBe('In Progress');
    expect(normalizeStatus('Something new')).toBe('Something new');
  });

  it('parses the date shapes found in exports', () => {
    expect(toDateISO('2024-03-09')).toBe('2024-03-09');
    expect(toDateISO('3/9/2024')).toBe('2024-03-09');
    expect(toDateISO('9/3/24')).toBe('2024-09-03');
    expect(toDateISO('25/3/2024')).toBe('2024-03-25');
    expect(toDateISO('')).toBe('');
  });

  it('splits valid, invalid and duplicate rows in the preview', () => {
    const preview = buildPreview({
      headers: ['Lead Number', 'Customer Name', 'Status', 'Lead Date'],
      mapping: { lead_number: 0, customer_name: 1, status: 2, date_lead_captured: 3 },
      rows: [
        { rowNumber: 2, cells: ['Q-1', 'Jane Doe', 'Sold', '1/5/2024'] },
        { rowNumber: 3, cells: ['q1', 'Jane Again', 'Lost', '1/6/2024'] },
        { rowNumber: 4, cells: ['', '', 'New', '1/7/2024'] },
        { rowNumber: 5, cells: ['Q-2', 'John Roe', 'won', '2/10/2024'] },
      ],
    });
    expect(preview.rows).toHaveLength(2);
    expect(preview.duplicates).toHaveLength(1);
    expect(preview.invalid).toHaveLength(1);
    expect(preview.rows[1].status).toBe('Sold');
    expect(preview.dateFrom).toBe('2024-01-05');
    expect(preview.dateTo).toBe('2024-02-10');
  });
});

describe('historical lead comparison metrics', () => {
  it('computes conversion to one decimal place', () => {
    expect(conversionRate(1, 3)).toBe(33.3);
    expect(conversionRate(0, 0)).toBe(0);
  });

  it('reports change against the historical baseline', () => {
    expect(changePct(100, 125)).toBe(25);
    expect(changePct(100, 80)).toBe(-20);
    expect(changePct(0, 5)).toBe(100);
    expect(changePct(0, 0)).toBe(0);
  });

  it('merges two period series and sorts by combined volume', () => {
    const merged = mergeSeries(
      toSeries([{ source: 'Home Depot', count: 10 }], 'source'),
      toSeries([{ source: 'Home Depot', count: 4 }, { source: 'Referral', count: 6 }], 'source'),
    );
    expect(merged[0]).toEqual({ label: 'Home Depot', historical: 10, current: 4 });
    expect(merged[1]).toEqual({ label: 'Referral', historical: 0, current: 6 });
  });

  it('counts sold from the status breakdown', () => {
    expect(soldFromStatus([{ status: 'Sold', count: 7 }, { status: 'Lost', count: 3 }])).toBe(7);
  });
});