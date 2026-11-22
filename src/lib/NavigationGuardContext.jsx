import React, { createContext, useContext, useRef, useCallback } from 'react';

const NavigationGuardContext = createContext(null);

export function NavigationGuardProvider({ children }) {
  const guardRef = useRef(null); // fn(path) => boolean — returns true if navigation should proceed

  const registerGuard = useCallback((fn) => {
    guardRef.current = fn;
    return () => { guardRef.current = null; };
  }, []);

  const checkGuard = useCallback((path) => {
    if (guardRef.current) return guardRef.current(path);
    return true; // no guard — allow navigation
  }, []);

  return (
    <NavigationGuardContext.Provider value={{ registerGuard, checkGuard }}>
      {children}
    </NavigationGuardContext.Provider>
  );
}

export function useNavigationGuard() {
  return useContext(NavigationGuardContext);
}