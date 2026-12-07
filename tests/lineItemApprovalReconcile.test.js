import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { reconcileApprovalDecision } from '../base44/shared/lineItemApprovalReconcile.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DECIDED_AT = '2026-12-01T15:00:00.000Z';

const baseRow = (patch = {}) => ({
  id: 'line-1',
  quote_id: 'quote-1',
  line_item_name: 'Custom vanity',
  description: 'Custom scope',
  quantity: 1,
  unit_price: 500,
  total_price: 500,
  is_custom: true,
  approval_status: 'Approved',
  approved_by: 'admin@tricoastrenos.com',
  approved_at: DECIDED_AT,
  approved_unit_price: 500,
  assigned_scopes: ['Labour'],
  scope_labour_prices: { Labour: 120, Plumbing: 380 },
  ...patch,
});

describe('reconcileApprovalDecision — admin scope pricing in the Quote Builder', () => {
  it('keeps scope pricing an admin changed after approving in the builder (decision stored without a timestamp)', () => {
    // Approved from the builder: the status was recorded without an approved_at.
    const stored = baseRow({ approved_at: null, approved_by: '' });
    const incoming = { ...stored, scope_labour_prices: { Labour: 900, Plumbing: 400 } };
    expect(reconcileApprovalDecision(stored, incoming).scope_labour_prices)
      .toEqual({ Labour: 900, Plumbing: 400 });
  });

  it('keeps the wording an admin changed after approving in the builder', () => {
    const stored = baseRow({ approved_at: null });
    const incoming = { ...stored, line_item_name: 'Custom vanity rebuild', description: 'Reworded scope' };
    const result = reconcileApprovalDecision(stored, incoming);
    expect(result.line_item_name).toBe('Custom vanity rebuild');
    expect(result.description).toBe('Reworded scope');
  });

  it('keeps scope pricing edited on a stamped approval the editor loaded', () => {
    const stored = baseRow();
    const incoming = { ...stored, scope_labour_prices: { Labour: 250, Plumbing: 725 } };
    const result = reconcileApprovalDecision(stored, incoming);
    expect(result.scope_labour_prices).toEqual({ Labour: 250, Plumbing: 725 });
    expect(result.approval_status).toBe('Approved');
  });

  it('keeps assigned scopes an admin added after approval', () => {
    const stored = baseRow();
    const incoming = { ...stored, assigned_scopes: ['Labour', 'Plumbing'] };
    expect(reconcileApprovalDecision(stored, incoming).assigned_scopes).toEqual(['Labour', 'Plumbing']);
  });

  it('overrides a copy that provably predates the decision', () => {
    const stored = baseRow();
    const stale = { ...stored, approval_status: 'Pending', approved_at: null, scope_labour_prices: { Labour: 0, Plumbing: 0 } };
    const result = reconcileApprovalDecision(stored, stale);
    expect(result.approval_status).toBe('Approved');
    expect(result.approved_by).toBe('admin@tricoastrenos.com');
    expect(result.unit_price).toBe(500);
    expect(result.scope_labour_prices).toEqual({ Labour: 120, Plumbing: 380 });
  });

  it('never drops an approved $750 line back to a stale $550', () => {
    const stored = baseRow({ approved_unit_price: 750, unit_price: 750, total_price: 750 });
    const stale = { ...stored, unit_price: 550, total_price: 550, approved_at: null, approval_status: 'Pending' };
    const result = reconcileApprovalDecision(stored, stale);
    expect(result.unit_price).toBe(750);
    expect(result.total_price).toBe(750);
  });

  it('accepts a deliberate re-price where the approved price moved with the line price', () => {
    const stored = baseRow();
    const incoming = { ...stored, unit_price: 640, approved_unit_price: 640, total_price: 640 };
    const result = reconcileApprovalDecision(stored, incoming);
    expect(result.unit_price).toBe(640);
    expect(result.approved_unit_price).toBe(640);
  });

  it('accepts a row sent back for approval after the decision', () => {
    const stored = baseRow();
    const incoming = {
      ...stored,
      approval_status: 'Pending',
      approval_reset_at: '2026-12-02T09:00:00.000Z',
      scope_labour_prices: { Labour: 40, Plumbing: 60 },
    };
    const result = reconcileApprovalDecision(stored, incoming);
    expect(result.approval_status).toBe('Pending');
    expect(result.scope_labour_prices).toEqual({ Labour: 40, Plumbing: 60 });
  });

  it('accepts a line that is no longer a custom item', () => {
    const stored = baseRow();
    const incoming = { ...stored, approval_status: 'N/A', is_custom: false };
    expect(reconcileApprovalDecision(stored, incoming).approval_status).toBe('N/A');
  });

  it('leaves a pending record untouched', () => {
    const stored = baseRow({ approval_status: 'Pending', approved_at: null, approved_by: '' });
    const incoming = { ...stored, scope_labour_prices: { Labour: 1, Plumbing: 2 } };
    expect(reconcileApprovalDecision(stored, incoming)).toEqual(incoming);
  });

  it('keeps a Rejected decision against a stale copy', () => {
    const stored = baseRow({ approval_status: 'Rejected' });
    const stale = { ...stored, approval_status: 'Pending', approved_at: null };
    expect(reconcileApprovalDecision(stored, stale).approval_status).toBe('Rejected');
  });

  it('is wired into the quote save', () => {
    const src = readFileSync(resolve(ROOT, 'base44/functions/saveQuoteLineItems/entry.ts'), 'utf8');
    expect(src).toContain("from '../../shared/lineItemApprovalReconcile.ts'");
    expect(src).toContain('reconcileApprovalDecision(match, payload)');
  });

  it('is stamped by the builder when an approver approves a custom line', () => {
    const src = readFileSync(resolve(ROOT, 'src/components/quote/ServiceLines.jsx'), 'utf8');
    expect(src).toContain('const stampApproval = (row) => {');
    expect(src).toContain('row.approved_at = new Date().toISOString();');
    expect(src).toContain('onClick={() => approveRow(idx)}');
  });
});