import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';
import { useInactivityTimeout } from '@/hooks/useInactivityTimeout';
import { stableArgsKey, setReadGatewayIdentity } from '@/lib/entityReadRetry';

const AuthContext = createContext();

const DEFAULT_TIMEOUTS_MINUTES = {
  admin: 120, finance: 60, scheduling: 60, sales_manager: 60, user: 30,
};
const DEFAULT_TIMEOUT_MS = 60 * 60 * 1000;

let cachedRoleTimeouts = null;

async function getRoleTimeoutForUser(role) {
  if (!cachedRoleTimeouts) {
    try {
      const results = await base44.entities.AppSettings.filter({ key: 'role_session_timeouts' });
      if (results.length > 0) {
        cachedRoleTimeouts = JSON.parse(results[0].value);
      } else {
        cachedRoleTimeouts = DEFAULT_TIMEOUTS_MINUTES;
      }
    } catch {
      cachedRoleTimeouts = DEFAULT_TIMEOUTS_MINUTES;
    }
  }
  const minutes = cachedRoleTimeouts[role] ?? cachedRoleTimeouts['user'] ?? 60;
  return minutes * 60 * 1000;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }
  const [isPasscodeVerified, setIsPasscodeVerified] = useState(false);
  const [sessionTimeoutMs, setSessionTimeoutMs] = useState(DEFAULT_TIMEOUT_MS);
  const queryClient = useQueryClient();

  const handleSessionTimeout = useCallback(async () => {
    console.log('Session timeout: requiring passcode re-verification');
    setIsPasscodeVerified(false);
    try {
      await base44.auth.updateMe({ passcode_verified: false });
    } catch (error) {
      console.error('Failed to update passcode_verified on timeout:', error);
    }
  }, []);

  const { resetTimer, clearTimer } = useInactivityTimeout({
    onTimeout: handleSessionTimeout,
    timeoutMs: sessionTimeoutMs,
    isEnabled: isAuthenticated && isPasscodeVerified
  });

  useEffect(() => {
    checkAppState();
  }, []);

  useEffect(() => {
    if (isAuthenticated && isPasscodeVerified) {
      resetTimer();
    } else {
      clearTimer();
    }
  }, [isAuthenticated, isPasscodeVerified, resetTimer, clearTimer]);

  // Identity guard. The entity-read gateway and the React Query cache are both
  // scoped to whoever is signed in. When that identity changes — sign-in, a
  // role/permission switch, or logout — every read still waiting for a slot is
  // dropped before it is sent, and the cached results of the previous identity
  // are discarded, so one user's data (or a pre-permission-change result) can
  // never be served to another. Reads already travelling to the server cannot
  // be recalled; the cache clear is what stops their answers being kept.
  const readIdentity = user?.id ? stableArgsKey([
    user.id, user.role, user.email, user.region, user.managed_regions, user.permissions,
  ]) : null;
  useEffect(() => {
    if (setReadGatewayIdentity(readIdentity)) queryClient.clear();
  }, [readIdentity, queryClient]);

  // Presence heartbeat: stamp last_active_at on the user record every 60s
  // so the Security Activity Log can show who is currently live in the system.
  const heartbeat = useCallback(async () => {
    try {
      await base44.auth.updateMe({ last_active_at: new Date().toISOString() });
    } catch (e) {
      // silent — presence is best-effort
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    heartbeat();
    const id = setInterval(heartbeat, 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') heartbeat(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [isAuthenticated, user, heartbeat]);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: `/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });
      
      try {
        const publicSettings = await appClient.get(`/prod/public-settings/by-id/${appParams.appId}`);
        setAppPublicSettings(publicSettings);
        
        // If we got the app public settings successfully, check if user is authenticated
        if (appParams.token) {
          await checkUserAuth();
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
          setAuthChecked(true);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      // Now check if the user is authenticated
      setIsLoadingAuth(true);
      const currentUser = await base44.auth.me();
      setUser(currentUser);
      setIsAuthenticated(true);
      // Restore passcode verification state from the user record (persisted across refreshes)
      setIsPasscodeVerified(!!currentUser?.passcode_verified);
      cachedRoleTimeouts = null; // refresh cache on each login
      const timeoutMs = await getRoleTimeoutForUser(currentUser?.role);
      setSessionTimeoutMs(timeoutMs);
      // Record first sign-in date if not already set
      if (!currentUser.first_sign_in_date) {
        base44.functions.invoke('recordFirstSignIn', {}).catch(() => {});
      }
      setIsLoadingAuth(false);
      setAuthChecked(true);
    } catch (error) {
      console.error('User auth check failed:', error);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setIsPasscodeVerified(false);
      setAuthChecked(true);
      
      // If user auth fails, it might be an expired token
      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      }
    }
  };

  const logout = (shouldRedirect = true) => {
    // Drop this identity's queued reads un-sent and discard its cached results
    // before the session goes away — the next sign-in starts from nothing.
    setReadGatewayIdentity(null);
    queryClient.clear();
    setUser(null);
    setIsAuthenticated(false);
    setIsPasscodeVerified(false);
    clearTimer();
    // Clear the persisted verification flag so the next login re-prompts the gate
    try { base44.auth.updateMe({ passcode_verified: false }); } catch (e) { /* best-effort */ }
    
    if (shouldRedirect) {
      // Use the SDK's logout method which handles token cleanup and redirect
      base44.auth.logout(window.location.href);
    } else {
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      isPasscodeVerified,
      setIsPasscodeVerified,
      logout,
      navigateToLogin,
      checkUserAuth,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};