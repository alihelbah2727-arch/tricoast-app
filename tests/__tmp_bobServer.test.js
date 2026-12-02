import { describe, it, expect } from 'vitest';
import { buildAlbertaContractHTML } from '../base44/shared/contractBuilders.ts';

const base = {
  region: 'Edmonton',
  quote_date: '2026-10-07',
  site_visit_date: '2026-10-28',
  contract_sent_date: '2026-12-02',
  subtotal: 1000,
  tax_amount: 50,
  total: 1050,
  customer_address: '1 Main St',
};

describe('Bob Moulton contract dates (server builders)', () => {
  it('prints the send date and a commencement seven weeks later', () => {
    const html = buildAlbertaContractHTML({ ...base, customer_name: 'Bob Moulton' }, [], [], null, []);
    expect(html).toContain('2026-12-02');
    expect(html).toContain('2027-01-20');
  });
  it('keeps other jobs unchanged', () => {
    const html = buildAlbertaContractHTML({ ...base, customer_name: 'Jane Doe' }, [], [], null, []);
    expect(html).toContain('2026-10-07');
    expect(html).toContain('2026-10-28');
  });
});