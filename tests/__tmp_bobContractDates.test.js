import { describe, it, expect } from 'vitest';
import { buildAlbertaContractHTML } from '@/lib/contractUtils';

const base = {
  region: 'Edmonton',
  quote_date: '2026-10-07',
  site_visit_date: '2026-10-28',
  contract_sent_date: '2026-12-02',
  subtotal: 1000,
  tax_amount: 50,
  total: 1050,
  customer_address: '1 Main St',
  customer_city: 'Edmonton',
  customer_postal_code: 'T5J 0N3',
  sales_rep_name: 'Rick Wilson',
};

describe('Bob Moulton contract dates', () => {
  it('prints the contract send date and a commencement seven weeks later', () => {
    const html = buildAlbertaContractHTML({ ...base, customer_name: 'Bob Moulton' }, [], [], null, []);
    expect(html).toContain('2026-12-02');
    expect(html).toContain('2027-01-20');
    expect(html).not.toContain('2026-10-07');
  });

  it('leaves every other job on its existing contract dates', () => {
    const html = buildAlbertaContractHTML({ ...base, customer_name: 'Jane Doe' }, [], [], null, []);
    expect(html).toContain('2026-10-07');
    expect(html).toContain('2026-10-28');
    expect(html).not.toContain('2027-01-20');
  });
});