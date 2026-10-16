import { useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { getRealtimeSync } from '@/lib/realtime/syncManager';

/**
 * Mounts the realtime sync engine for the authenticated session and tears it
 * down on logout. No UI — purely a side-effect owner so every screen gets live
 * invalidation + polling fallback without each page wiring its own subscriptions.
 */
export default function RealtimeSyncProvider({ children }) {
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    const sync = getRealtimeSync({ queryClient: queryClientInstance, base44 });
    sync.start();
    return () => {
      sync.stop();
    };
  }, [isAuthenticated]);

  return children;
}