// @vitest-environment jsdom
/**
 * Modules covered: src/lib/usePersistentToggle.js, src/lib/useTheme.js,
 * src/lib/useRecentToEmails.js, src/lib/useResolveUserName.js,
 * src/lib/realtime/useOptimisticMutation.js
 *
 * Finding IDs: NEW-G8-1 (optimistic rollback writes the snapshot tuple list into
 * the cache instead of the old data).
 *
 * Plain English: small browser-state hooks. Panels remember open/closed in
 * localStorage; the theme toggles the `dark` class; the recent-recipients list
 * keeps the 20 newest valid addresses and saves them to the user's profile; the
 * name resolver turns an email (or "Name <email>") into a person's name. The
 * optimistic-mutation wrapper shows a change instantly and should put the cache
 * back exactly as it was when the save fails — today it does not (NEW-G8-1).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { makeQueryClient, wrapperFor } from './g8-helpers.jsx';

const mocks = vi.hoisted(() => ({
  base44: { auth: { updateMe: vi.fn() } },
  auth: { user: null },
  users: { data: [] },
}));
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/lib/useAllUsers', () => ({ useAllUsers: () => mocks.users }));

import usePersistentToggle from '@/lib/usePersistentToggle';
import { useTheme } from '@/lib/useTheme';
import { useRecentToEmails } from '@/lib/useRecentToEmails';
import { useResolveUserName } from '@/lib/useResolveUserName';
import { useOptimisticMutation } from '@/lib/realtime/useOptimisticMutation';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.base44.auth.updateMe.mockResolvedValue({});
  mocks.auth.user = null;
  mocks.users.data = [];
  document.documentElement.classList.remove('dark');
});

describe('usePersistentToggle', () => {
  it('starts at the default, then remembers the choice under tricoast:panel:<key>', () => {
    const { result } = renderHook(() => usePersistentToggle('notes', true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem('tricoast:panel:notes')).toBe('0');
    act(() => result.current[1]((prev) => !prev));
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem('tricoast:panel:notes')).toBe('1');
  });

  it('reads a stored value over the default; unknown stored values fall back to the default', () => {
    localStorage.setItem('tricoast:panel:a', '1');
    localStorage.setItem('tricoast:panel:b', 'yes');
    expect(renderHook(() => usePersistentToggle('a', false)).result.current[0]).toBe(true);
    expect(renderHook(() => usePersistentToggle('b', false)).result.current[0]).toBe(false);
    localStorage.setItem('tricoast:panel:c', '0');
    expect(renderHook(() => usePersistentToggle('c', true)).result.current[0]).toBe(false);
  });

  it('survives storage that throws (private mode)', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const { result } = renderHook(() => usePersistentToggle('x', true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    get.mockRestore(); set.mockRestore();
  });
});

describe('useTheme', () => {
  it('defaults to light, toggles to dark (adds the class, stores it) and back', () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('light');
    expect(localStorage.getItem('tricoast-theme')).toBe('light');
    act(() => result.current.toggle());
    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('tricoast-theme')).toBe('dark');
    act(() => result.current.toggle());
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('restores a stored dark theme; ignores a junk stored value', () => {
    localStorage.setItem('tricoast-theme', 'dark');
    expect(renderHook(() => useTheme()).result.current.theme).toBe('dark');
    localStorage.setItem('tricoast-theme', 'purple');
    expect(renderHook(() => useTheme()).result.current.theme).toBe('light');
  });
});

describe('useRecentToEmails', () => {
  it('merges the profile list with the legacy localStorage list, profile first, de-duplicated', () => {
    mocks.auth.user = { email: 'rep@example.test', recent_to_emails: ['a@x.test', 'b@x.test'] };
    localStorage.setItem('recent_to_emails', JSON.stringify(['b@x.test', 'c@x.test']));
    const { result } = renderHook(() => useRecentToEmails());
    expect(result.current.recent).toEqual(['a@x.test', 'b@x.test', 'c@x.test']);
  });

  it('records only valid trimmed addresses, newest first, and writes them to the profile + storage', () => {
    mocks.auth.user = { email: 'rep@example.test', recent_to_emails: ['old@x.test'] };
    const { result } = renderHook(() => useRecentToEmails());
    act(() => result.current.record([' new@x.test ', 'not-an-email', '', 42, 'old@x.test']));
    expect(result.current.recent).toEqual(['new@x.test', 'old@x.test']);
    expect(mocks.base44.auth.updateMe).toHaveBeenCalledWith({ recent_to_emails: ['new@x.test', 'old@x.test'] });
    expect(JSON.parse(localStorage.getItem('recent_to_emails'))).toEqual(['new@x.test', 'old@x.test']);
  });

  it('a single string works; nothing valid means no write at all', () => {
    const { result } = renderHook(() => useRecentToEmails('po_recent'));
    act(() => result.current.record('bad address'));
    expect(mocks.base44.auth.updateMe).not.toHaveBeenCalled();
    act(() => result.current.record('one@x.test'));
    expect(result.current.recent).toEqual(['one@x.test']);
    expect(mocks.base44.auth.updateMe).toHaveBeenCalledWith({ po_recent: ['one@x.test'] });
  });

  it('caps the list at 20 entries, dropping the oldest', () => {
    const seed = Array.from({ length: 20 }, (_, i) => `u${i}@x.test`);
    mocks.auth.user = { recent_to_emails: seed };
    const { result } = renderHook(() => useRecentToEmails());
    act(() => result.current.record('newest@x.test'));
    expect(result.current.recent).toHaveLength(20);
    expect(result.current.recent[0]).toBe('newest@x.test');
    expect(result.current.recent).not.toContain('u19@x.test');
  });

  it('corrupt legacy storage is ignored', () => {
    localStorage.setItem('recent_to_emails', '{not json');
    expect(renderHook(() => useRecentToEmails()).result.current.recent).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: recipient de-duplication is case-sensitive', () => {
    it('"Bob@X.test" and "bob@x.test" are kept as two entries', () => {
      const { result } = renderHook(() => useRecentToEmails());
      act(() => result.current.record(['bob@x.test']));
      act(() => result.current.record(['Bob@X.test']));
      expect(result.current.recent).toEqual(['Bob@X.test', 'bob@x.test']);
    });
  });
});

describe('useResolveUserName', () => {
  it('maps a known email (any case) to the full name; "Name <email>" resolves the email part', () => {
    mocks.users.data = [
      { email: 'Jane.Doe@example.test', full_name: 'Jane Doe' },
      { email: 'noname@example.test' },
      { full_name: 'No Email' },
    ];
    const { result } = renderHook(() => useResolveUserName());
    const resolve = result.current;
    expect(resolve('jane.doe@EXAMPLE.test')).toBe('Jane Doe');
    expect(resolve('J. Doe <jane.doe@example.test>')).toBe('Jane Doe');
    expect(resolve('noname@example.test')).toBe('noname@example.test');
    expect(resolve('stranger@example.test')).toBe('stranger@example.test');
    expect(resolve('Someone <stranger@example.test>')).toBe('Someone <stranger@example.test>');
    expect(resolve('')).toBe('');
    expect(resolve(null)).toBe(null);
  });
});

describe('useOptimisticMutation', () => {
  const setup = (opts) => {
    const qc = makeQueryClient();
    qc.setQueryData(['quotes', 'list'], [{ id: 'q1', status: 'Draft' }]);
    const { result } = renderHook(() => useOptimisticMutation(opts), { wrapper: wrapperFor(qc) });
    return { qc, result };
  };
  const applyOptimistic = (old, vars) => (old || []).map((q) => (q.id === vars.id ? { ...q, status: vars.status } : q));

  it('patches the cache before the server answers and invalidates the extra keys on settle', async () => {
    let release;
    const mutationFn = vi.fn(() => new Promise((r) => { release = r; }));
    const { qc, result } = setup({ mutationFn, optimisticKeys: [['quotes']], applyOptimistic, invalidateKeys: [['reports']] });
    const inv = vi.spyOn(qc, 'invalidateQueries');
    act(() => { result.current.mutate({ id: 'q1', status: 'Sent' }); });
    await waitFor(() => expect(qc.getQueryData(['quotes', 'list'])).toEqual([{ id: 'q1', status: 'Sent' }]));
    await act(async () => { release({ ok: true }); });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(inv).toHaveBeenCalledWith({ queryKey: ['reports'], refetchType: 'active' });
    expect(qc.getQueryData(['quotes', 'list'])).toEqual([{ id: 'q1', status: 'Sent' }]);
  });

  it('without applyOptimistic nothing is patched', async () => {
    const { qc, result } = setup({ mutationFn: async () => 1, optimisticKeys: [['quotes']] });
    await act(async () => { await result.current.mutateAsync({ id: 'q1', status: 'Sent' }); });
    expect(qc.getQueryData(['quotes', 'list'])).toEqual([{ id: 'q1', status: 'Draft' }]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G8-1: a failed save restores the cached list exactly as it was', async () => {
    const { qc, result } = setup({
      mutationFn: async () => { throw new Error('server said no'); },
      optimisticKeys: [['quotes']], applyOptimistic,
    });
    await act(async () => { await result.current.mutateAsync({ id: 'q1', status: 'Sent' }).catch(() => {}); });
    expect(qc.getQueryData(['quotes', 'list'])).toEqual([{ id: 'q1', status: 'Draft' }]);
  });

  it('pins today (NEW-G8-1): after a failed save the cache holds the [queryKey, data] snapshot tuples', async () => {
    const { qc, result } = setup({
      mutationFn: async () => { throw new Error('server said no'); },
      optimisticKeys: [['quotes']], applyOptimistic,
    });
    await act(async () => { await result.current.mutateAsync({ id: 'q1', status: 'Sent' }).catch(() => {}); });
    expect(qc.getQueryData(['quotes', 'list'])).toEqual([[['quotes', 'list'], [{ id: 'q1', status: 'Draft' }]]]);
  });
});
