export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

const trimTrailingSlashes = (value) => value.replace(/\/+$/, '');

export const apiUrl = (path = '') => {
  const baseUrl = trimTrailingSlashes(API_BASE_URL);
  const normalizedPath = String(path).startsWith('/') ? String(path) : `/${path}`;

  if (!baseUrl) {
    return normalizedPath;
  }

  const baseIncludesApi = baseUrl.endsWith('/api');
  const pathStartsWithApi = normalizedPath === '/api' || normalizedPath.startsWith('/api/');

  if (baseIncludesApi && pathStartsWithApi) {
    return `${baseUrl}${normalizedPath.slice('/api'.length)}`;
  }

  return `${baseUrl}${normalizedPath}`;
};

export const getOAuthBackendOrigin = () => {
  const baseUrl = trimTrailingSlashes(API_BASE_URL);
  if (baseUrl) {
    return baseUrl.endsWith('/api') ? baseUrl.slice(0, -'/api'.length) : baseUrl;
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port } = window.location;
    if ((hostname === 'localhost' || hostname === '127.0.0.1') && port && port !== '8081') {
      return `${protocol}//${hostname}:8081`;
    }
    return window.location.origin;
  }
  return 'http://localhost:8081';
};
