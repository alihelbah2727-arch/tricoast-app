import { useMemo } from 'react';
import { useAllUsers } from '@/lib/useAllUsers';

/**
 * Returns a function that maps a stored "actor" value (email or name) to a
 * human-friendly display name. If the value is a known user's email, that
 * user's full_name is returned; otherwise the original value is returned
 * unchanged (so a stored name still shows, and unknown emails aren't blanked).
 */
export function useResolveUserName() {
  const { data: users = [] } = useAllUsers();

  const emailToName = useMemo(() => {
    const map = {};
    for (const u of users) {
      if (!u?.email) continue;
      map[u.email.toLowerCase()] = u.full_name || u.email;
    }
    return map;
  }, [users]);

  return (value) => {
    if (!value) return value;
    const key = String(value).toLowerCase();
    // Exact email match
    if (emailToName[key]) return emailToName[key];
    // value might be "Name <email>" style — resolve the email portion
    const m = String(value).match(/<([^>]+)>/);
    if (m && emailToName[m[1].toLowerCase()]) return emailToName[m[1].toLowerCase()];
    return value;
  };
}