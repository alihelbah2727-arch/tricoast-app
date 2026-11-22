import { describe, it, expect, vi } from 'vitest';
vi.mock('@/api/base44Client', () => ({ base44: { entities: { Lead: {} }, functions: { invoke: async () => ({ data: {} }) } } }));

const { parseCsv, mapRow, planRows, CSV_TEMPLATE } = await import('@/lib/leadBulkImport');

describe('lead bulk import', () => {
  it('parses quoted fields with commas', () => {
    const { headers, rows } = parseCsv('name,notes\n"Doe, Jane",hello\n');
    expect(headers).toEqual(['name', 'notes']);
    expect(rows[0].name).toBe('Doe, Jane');
  });

  it('parses template', () => {
    const { rows } = parseCsv(CSV_TEMPLATE);
    expect(rows.length).toBe(2);
    const mapped = mapRow(rows[0]);
    expect(mapped.fields.customer_name).toBe('John Smith');
    expect(mapped.fields.status).toBe('New');
    expect(mapped.fields.renovation_type).toBe('3PC Bathroom');
  });

  it('flags unknown values as warnings and missing name as error', () => {
    const m1 = mapRow({ name: 'A', status: 'Weird', 'reno type': 'Nope', date: 'not-a-date' });
    expect(m1.issues.length).toBe(3);
    const m2 = mapRow({ email: 'a@b.com' });
    const plan = planRows([{ ...m2, rowNumber: 2 }], { byEmail: new Map(), byPhone: new Map() });
    expect(plan[0].action).toBe('skip');
    expect(plan[0].errors[0]).toMatch(/required/);
  });

  it('plans create / update / duplicate skip', () => {
    const rowA = { ...mapRow({ name: 'A', email: 'A@B.com' }), rowNumber: 2 };
    const rowB = { ...mapRow({ name: 'B', email: 'a@b.com' }), rowNumber: 3 };
    const index = { byEmail: new Map([['a@b.com', { id: 'lead1', customer_name: 'A', lead_number: '1005' }]]), byPhone: new Map() };
    const plan = planRows([rowA, rowB], index);
    expect(plan[0].action).toBe('update');
    expect(plan[1].action).toBe('skip');
  });
});
