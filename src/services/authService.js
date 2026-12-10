import { apiUrl, getOAuthBackendOrigin } from './apiConfig';

const AUTH_KEY = 'solarscope.auth';
const SESSION_KEY = 'solarscope.session';
const SESSION_EXPIRED_KEY = 'solarscope.session_expired';
const OAUTH_PENDING_KEY = 'solarscope.oauth.pending';
const WORKSPACE_OWNER_KEY = 'solarscope.workspace.owner';
const WORKSPACE_STORAGE_KEYS = [
  'solarscope.rooftop',
  'latestAnalysis',
  'solarscope.latestAnalysis',
  'solarscope.model3dJob',
  'solarscope.model3dHistory',
  'solarscope.meshy.latestModel',
  'solarscope.meshy.generations',
  'solarscope.notifications.seenAt',
];

const normalizeEmail = (email) => (email ? String(email).trim().toLowerCase() : '');

const OAUTH_ERROR_MESSAGES = {
  oauth_cancelled: 'Google sign-in was cancelled. You can try again or sign in with email and password.',
  oauth_session_expired: 'Your Google authentication session expired or became invalid. Please try again.',
  oauth_invalid_token: 'Google identity verification failed. Please try signing in again.',
  oauth_email_unverified: 'Your Google account email is not verified. Please verify it with Google and try again.',
  oauth_linking_blocked:
    'An account with this email requires password authentication and cannot be linked automatically.',
  oauth_not_configured:
    'Google Sign-In is not configured on the server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the backend environment.',
  oauth_failed: 'Google authentication failed. Please try again or use your email and password.',
};

export const decodeJwtPayload = (token) => {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(normalized));
  } catch {
    return null;
  }
};

export const getJwtExpiryMs = (token) => {
  const decoded = decodeJwtPayload(token);
  return decoded?.exp ? decoded.exp * 1000 : null;
};

export const isJwtExpired = (token) => {
  if (!token) return true;
  const expMs = getJwtExpiryMs(token);
  if (!expMs) return false;
  // Expired if current time >= exp in milliseconds (with 15s safety buffer)
  return Date.now() >= expMs - 15000;
};

const decodeJwtRole = (token) => {
  const decoded = decodeJwtPayload(token);
  return decoded?.role || 'ROLE_USER';
};

export const notifyUnauthorized = () => {
  try {
    sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
    window.dispatchEvent(new CustomEvent('solarscope:auth:unauthorized'));
  } catch {
    // Ignore in non-browser env
  }
};

const requestJson = async (url, options) => {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });

  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized();
    }
    let message = 'Authentication request failed.';
    try {
      const body = await response.json();
      if (Array.isArray(body.fieldErrors) && body.fieldErrors.length > 0) {
        message = body.fieldErrors.map((error) => `${error.field}: ${error.message}`).join(', ');
      } else {
        message = body.message || message;
      }
    } catch {
      // Keep the default message for non-JSON responses.
    }
    throw new Error(message);
  }

  if (response.status === 204) return null;
  return response.json();
};

const readJson = (storage, key, fallback) => {
  try {
    const value = storage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (storage, key, value) => {
  storage.setItem(key, JSON.stringify(value));
};

const clearAuthStorage = () => {
  localStorage.removeItem(AUTH_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(OAUTH_PENDING_KEY);
};

const clearWorkspaceStorage = () => {
  try {
    WORKSPACE_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    localStorage.removeItem(WORKSPACE_OWNER_KEY);
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('solarscope:analysis-updated', { detail: null }));
  } catch {
    // Ignore storage cleanup errors
  }
};

const prepareWorkspaceForUser = (email, { forceReset = false } = {}) => {
  const nextOwner = normalizeEmail(email);
  try {
    const previousAuth = readJson(localStorage, AUTH_KEY, null) || readJson(sessionStorage, SESSION_KEY, null);
    const previousOwner =
      normalizeEmail(localStorage.getItem(WORKSPACE_OWNER_KEY)) ||
      normalizeEmail(previousAuth?.user?.email);
    const hasUntaggedWorkspace = WORKSPACE_STORAGE_KEYS.some((key) => localStorage.getItem(key) !== null);

    if (forceReset || !nextOwner || (previousOwner && previousOwner !== nextOwner) || (!previousOwner && hasUntaggedWorkspace)) {
      clearWorkspaceStorage();
    }
    if (nextOwner) {
      localStorage.setItem(WORKSPACE_OWNER_KEY, nextOwner);
    }
  } catch {
    // Ignore storage owner sync errors
  }
};

export const authService = {
  getStoredAuth() {
    const storedAuth = readJson(localStorage, AUTH_KEY, null) || readJson(sessionStorage, SESSION_KEY, null);

    if (storedAuth) {
      if (!storedAuth.token || isJwtExpired(storedAuth.token)) {
        console.warn('[authService] Stored JWT token has expired or is invalid. Clearing expired session.');
        clearAuthStorage();
        try {
          sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
        } catch {
          // ignore
        }
        return null;
      }
    }

    return storedAuth;
  },

  getOAuthErrorMessage(errorCode) {
    if (!errorCode) return OAUTH_ERROR_MESSAGES.oauth_failed;
    return OAUTH_ERROR_MESSAGES[errorCode] || OAUTH_ERROR_MESSAGES.oauth_failed;
  },

  markSessionExpired() {
    try {
      sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
    } catch {
      // ignore
    }
  },

  consumeSessionExpired() {
    try {
      const flagged = sessionStorage.getItem(SESSION_EXPIRED_KEY);
      if (flagged) {
        sessionStorage.removeItem(SESSION_EXPIRED_KEY);
        return 'Your session has expired. Please sign in again.';
      }
    } catch {
      // ignore
    }
    return '';
  },

  async login({ email, password, remember }) {
    const loginResponse = await requestJson(apiUrl('/api/auth/login'), {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (!loginResponse.token) {
      throw new Error('Login did not return an authentication token.');
    }

    const decoded = decodeJwtPayload(loginResponse.token);
    const authPayload = {
      user: {
        fullName: decoded?.username || email.split('@')[0],
        email: decoded?.email || email,
        role: decodeJwtRole(loginResponse.token),
        authProvider: decoded?.authProvider || 'LOCAL',
      },
      token: loginResponse.token,
      type: loginResponse.type || 'Bearer',
      authenticatedAt: new Date().toISOString(),
    };

    prepareWorkspaceForUser(authPayload.user.email);
    clearAuthStorage();
    sessionStorage.removeItem(SESSION_EXPIRED_KEY);
    writeJson(remember ? localStorage : sessionStorage, remember ? AUTH_KEY : SESSION_KEY, authPayload);

    return authPayload;
  },

  async loginDemoUser() {
    return await this.login({
      email: 'user@solarsaas.com',
      password: 'User@12345',
      remember: true,
    });
  },

  async initiateGoogleLogin({ remember = false } = {}) {
    if (typeof window === 'undefined') return;

    const statusEndpoint = `${getOAuthBackendOrigin()}/api/auth/oauth2/status`;
    let statusPayload;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(statusEndpoint, {
        method: 'GET',
        credentials: 'include',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error(
            `Google Sign-In is not available on ${getOAuthBackendOrigin()} (HTTP 404). Deploy or start the updated Spring Boot backend with OAuth2 endpoints.`
          );
        }
        throw new Error('Google Sign-In service is currently unavailable. Please try again later.');
      }
      statusPayload = await response.json();
    } catch (error) {
      if (error?.name === 'AbortError' || error instanceof TypeError) {
        throw new Error('Unable to reach the authentication server. Please check your connection and try again.');
      }
      throw error;
    }

    if (!statusPayload?.googleEnabled) {
      throw new Error(OAUTH_ERROR_MESSAGES.oauth_not_configured);
    }

    const callbackUrl = `${window.location.origin}/auth/oauth/callback`;
    const authorizeUrl = new URL(`${getOAuthBackendOrigin()}/api/auth/oauth2/google`);
    authorizeUrl.searchParams.set('redirect_uri', callbackUrl);
    authorizeUrl.searchParams.set('remember', remember ? 'true' : 'false');

    sessionStorage.setItem(OAUTH_PENDING_KEY, String(Date.now()));
    window.location.assign(authorizeUrl.toString());
  },

  async exchangeOAuthCode(code) {
    if (!code || !String(code).trim()) {
      throw new Error(OAUTH_ERROR_MESSAGES.oauth_session_expired);
    }

    const response = await fetch(apiUrl('/api/auth/oauth2/exchange'), {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: String(code).trim() }),
    });

    if (!response.ok) {
      let message = OAUTH_ERROR_MESSAGES.oauth_session_expired;
      try {
        const body = await response.json();
        if (body?.message) {
          message = body.message;
        }
      } catch {
        // use default message
      }
      throw new Error(message);
    }

    const payload = await response.json();
    if (!payload?.token || isJwtExpired(payload.token)) {
      throw new Error(OAUTH_ERROR_MESSAGES.oauth_invalid_token);
    }

    const decoded = decodeJwtPayload(payload.token);
    const email = payload.user?.email || decoded?.email || decoded?.sub || '';
    const authPayload = {
      user: {
        fullName: payload.user?.fullName || decoded?.username || (email ? email.split('@')[0] : 'SolarScope User'),
        email,
        role: payload.user?.role || decodeJwtRole(payload.token),
        authProvider: payload.user?.authProvider || decoded?.authProvider || 'GOOGLE',
        avatarUrl: payload.user?.avatarUrl || null,
      },
      token: payload.token,
      type: payload.type || 'Bearer',
      authenticatedAt: new Date().toISOString(),
    };

    prepareWorkspaceForUser(authPayload.user.email);
    clearAuthStorage();
    sessionStorage.removeItem(SESSION_EXPIRED_KEY);
    // Avoid persisting OAuth session tokens in localStorage unless explicitly opted into remember-me
    const useLocalStorage = Boolean(payload.remember);
    writeJson(useLocalStorage ? localStorage : sessionStorage, useLocalStorage ? AUTH_KEY : SESSION_KEY, authPayload);

    return authPayload;
  },

  async signup({ fullName, email, password }) {
    await requestJson(apiUrl('/api/auth/register'), {
      method: 'POST',
      body: JSON.stringify({ name: fullName, email, password }),
    });
    const loginResponse = await requestJson(apiUrl('/api/auth/login'), {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (!loginResponse.token) {
      throw new Error('Signup did not return an authentication token.');
    }

    const authPayload = {
      user: {
        fullName,
        email,
        role: decodeJwtRole(loginResponse.token),
        authProvider: 'LOCAL',
      },
      token: loginResponse.token,
      type: loginResponse.type || 'Bearer',
      authenticatedAt: new Date().toISOString(),
    };

    clearAuthStorage();
    prepareWorkspaceForUser(authPayload.user.email, { forceReset: true });
    writeJson(localStorage, AUTH_KEY, authPayload);
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_EXPIRED_KEY);

    return authPayload;
  },

  logout() {
    clearAuthStorage();
    clearWorkspaceStorage();
    try {
      fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore logout network issues
    }
  },
};
