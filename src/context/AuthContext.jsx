import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authService, getJwtExpiryMs, isJwtExpired } from '../services/authService';
import { AuthContext } from './authContextValue';

const mergeSavedProfileForEmail = (authData) => {
  if (!authData?.user?.email) return authData;
  try {
    const key = `solarscope.settings.${String(authData.user.email).trim().toLowerCase()}`;
    const raw = localStorage.getItem(key);
    if (!raw) return authData;
    const saved = JSON.parse(raw);
    const mergedUser = {
      ...authData.user,
      ...(saved?.fullName ? { fullName: saved.fullName } : {}),
      ...(saved?.avatarColor ? { avatarColor: saved.avatarColor } : {}),
    };
    const nextAuth = { ...authData, user: mergedUser };
    if (localStorage.getItem('solarscope.auth')) {
      localStorage.setItem('solarscope.auth', JSON.stringify(nextAuth));
    } else if (sessionStorage.getItem('solarscope.session')) {
      sessionStorage.setItem('solarscope.session', JSON.stringify(nextAuth));
    }
    return nextAuth;
  } catch {
    return authData;
  }
};

export const AuthProvider = ({ children }) => {
  const [auth, setAuth] = useState(() => mergeSavedProfileForEmail(authService.getStoredAuth()));
  const inFlightOAuthExchanges = useRef(new Map());

  useEffect(() => {
    const handleUnauthorized = () => {
      authService.markSessionExpired();
      authService.logout();
      setAuth(null);
    };

    window.addEventListener('solarscope:auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('solarscope:auth:unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    const token = auth?.token;
    if (!token) return;

    if (isJwtExpired(token)) {
      authService.markSessionExpired();
      authService.logout();
      const id = setTimeout(() => setAuth(null), 0);
      return () => clearTimeout(id);
    }

    const expMs = getJwtExpiryMs(token);
    if (!expMs) return;

    const msUntilBuffer = expMs - 15000 - Date.now();
    if (msUntilBuffer <= 0) {
      authService.markSessionExpired();
      authService.logout();
      const id = setTimeout(() => setAuth(null), 0);
      return () => clearTimeout(id);
    }

    // Cap single timer delay safely below 2^31-1 ms
    const delay = Math.min(msUntilBuffer, 2_000_000_000);
    const timeoutId = setTimeout(() => {
      if (isJwtExpired(token)) {
        authService.markSessionExpired();
        authService.logout();
        setAuth(null);
      }
    }, delay);

    return () => clearTimeout(timeoutId);
  }, [auth?.token]);

  const value = useMemo(
    () => ({
      user: auth?.user || null,
      isAuthenticated: Boolean(auth?.user && auth?.token && !isJwtExpired(auth.token)),
      async login(credentials) {
        const nextAuth = mergeSavedProfileForEmail(await authService.login(credentials));
        setAuth(nextAuth);
        return nextAuth;
      },
      async initiateGoogleLogin(options) {
        return authService.initiateGoogleLogin(options);
      },
      async completeOAuthLogin(code) {
        const existingPromise = inFlightOAuthExchanges.current.get(code);
        if (existingPromise) {
          const resolvedAuth = mergeSavedProfileForEmail(await existingPromise);
          setAuth(resolvedAuth);
          return resolvedAuth;
        }

        const exchangePromise = authService.exchangeOAuthCode(code).finally(() => {
          inFlightOAuthExchanges.current.delete(code);
        });
        inFlightOAuthExchanges.current.set(code, exchangePromise);

        const nextAuth = mergeSavedProfileForEmail(await exchangePromise);
        setAuth(nextAuth);
        return nextAuth;
      },
      async signup(payload) {
        const nextAuth = mergeSavedProfileForEmail(await authService.signup(payload));
        setAuth(nextAuth);
        return nextAuth;
      },
      logout() {
        authService.logout();
        setAuth(null);
      },
      updateUser(partialUser) {
        if (!partialUser || typeof partialUser !== 'object') return;
        setAuth((prev) => {
          if (!prev?.user) return prev;
          const nextUser = { ...prev.user, ...partialUser };
          const nextAuth = { ...prev, user: nextUser };
          try {
            if (localStorage.getItem('solarscope.auth')) {
              localStorage.setItem('solarscope.auth', JSON.stringify(nextAuth));
            } else if (sessionStorage.getItem('solarscope.session')) {
              sessionStorage.setItem('solarscope.session', JSON.stringify(nextAuth));
            }
          } catch {
            // Non-blocking storage sync
          }
          return nextAuth;
        });
      },
    }),
    [auth]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
