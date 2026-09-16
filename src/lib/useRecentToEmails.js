import { useState, useCallback } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Recently-typed "To" recipients for email compose dialogs.
 * Persisted on the user's profile (server-side) so they survive cookie / site-data
 * clears; localStorage is read once as a bootstrap to migrate any pre-existing list.
 * Mirrors the purchasing-hub PO dialog behaviour across every email "To" field.
 */
export function useRecentToEmails(field = 'recent_to_emails') {
  const { user } = useAuth();
  const [recent, setRecent] = useState(() => {
    const server = Array.isArray(user?.[field]) ? user[field] : [];
    let legacy = [];
    try { legacy = JSON.parse(localStorage.getItem(field) || '[]'); } catch { /* ignore */ }
    return Array.from(new Set([...server, ...legacy])).slice(0, 20);
  });

  const record = useCallback((emails) => {
    const valid = (Array.isArray(emails) ? emails : [emails])
      .map(e => (typeof e === 'string' ? e.trim() : ''))
      .filter(e => e && EMAIL_RE.test(e));
    if (!valid.length) return;
    setRecent(prev => {
      const next = Array.from(new Set([...valid, ...prev])).slice(0, 20);
      try { base44.auth.updateMe({ [field]: next }).catch(() => {}); } catch { /* ignore */ }
      try { localStorage.setItem(field, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [field]);

  return { recent, record };
}