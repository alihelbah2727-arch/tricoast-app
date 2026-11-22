// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useActiveComplianceIssues.js (with real lib/inactiveOwners).
 * Findings: none.
 * Plain English: Finance/HR "payment holds" = expired credentials + restricted
 * installers, but anything owned by a deactivated subcontractor, vendor or
 * installer is not an active hold. A failed read counts as "nothing", never a crash.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const ent = vi.hoisted(() => ({
  VendorCredential: { list: vi.fn() }, Subcontractor: { list: vi.fn() }, Vendor: { list: vi.fn() }, Installer: { list: vi.fn() },
}));
vi.mock('@/api/base44Client', () => ({ base44: { entities: ent } }));
import useActiveComplianceIssues from '@/hooks/useActiveComplianceIssues';

afterEach(cleanup);
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

describe('useActiveComplianceIssues', () => {
  it('excludes holds owned by inactive owners and totals the rest', async () => {
    ent.VendorCredential.list.mockResolvedValue([
      { id: 'c1', status: 'Expired', owner_type: 'subcontractor', owner_id: 'sub-active' },
      { id: 'c2', status: 'Expired', owner_type: 'subcontractor', owner_id: 'sub-gone' },
      { id: 'c3', status: 'Expired', owner_id: 'ven-gone' }, // owner_type defaults to vendor
      { id: 'c4', status: 'Valid', owner_type: 'installer', owner_id: 'i1' },
      { id: 'c5', status: 'Expired' }, // no owner -> counted
    ]);
    ent.Subcontractor.list.mockResolvedValue([{ id: 'sub-active', is_active: true }, { id: 'sub-gone', is_active: false }]);
    ent.Vendor.list.mockResolvedValue([{ id: 'ven-gone', is_active: false }]);
    ent.Installer.list.mockResolvedValue([
      { id: 'i1', is_restricted: true },
      { id: 'i2', is_restricted: true, is_active: false },
      { id: 'i3', is_restricted: true, vendor_id: 'ven-gone' },
      { id: 'i4', is_restricted: 'yes' }, // must be strictly true
    ]);
    const { result } = renderHook(() => useActiveComplianceIssues(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.total).toBe(3));
    expect(result.current.expiredCredentials.map((c) => c.id)).toEqual(['c1', 'c5']);
    expect(result.current.restrictedInstallers.map((i) => i.id)).toEqual(['i1']);
    expect(ent.VendorCredential.list).toHaveBeenCalledWith(null, 2000);
    expect(ent.Subcontractor.list).toHaveBeenCalledWith('name', 500);
    expect(ent.Installer.list).toHaveBeenCalledWith(null, 2000);
  });

  it('failed reads count as empty lists (total 0, not an error)', async () => {
    for (const e of Object.values(ent)) e.list.mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useActiveComplianceIssues(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current).toMatchObject({ total: 0, expiredCredentials: [], restrictedInstallers: [] });
  });
});
