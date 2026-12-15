const DEFAULT_API_BASE_URL = 'http://localhost:3000/api/v1';

export function getApiBaseUrl(): string {
  let base = (process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL)
    .trim()
    .replace(/\/$/, '');

  // If running on a real smartphone over local Wi-Fi (e.g. 192.168.x.x:3001),
  // swap localhost/127.0.0.1 for the host machine's LAN IP so API calls succeed on mobile.
  if (typeof window !== 'undefined') {
    const currentHost = window.location.hostname;
    const isBrowserOnLan =
      currentHost &&
      currentHost !== 'localhost' &&
      currentHost !== '127.0.0.1';
    if (isBrowserOnLan && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(base)) {
      base = base.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/i, `$1${currentHost}`);
    }
  }

  // If the env var points to the API domain root, ensure the expected Nest prefix exists.
  if (/\/api\/v1$/i.test(base)) {
    return base;
  }

  return `${base}/api/v1`;
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, signal } = options;

  const token = typeof window !== 'undefined' ? localStorage.getItem('ob_token') : null;

  const config: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(signal ? { signal } : {}),
  };

  if (body) {
    config.body = JSON.stringify(body);
  }

  const response = await fetch(`${getApiBaseUrl()}${endpoint}`, config);

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Error de red' }));
    throw new Error(error.message || 'Error en la solicitud');
  }

  return response.json();
}

export const api = {
  get: <T>(endpoint: string, options?: { signal?: AbortSignal }) =>
    request<T>(endpoint, { signal: options?.signal }),
  post: <T>(endpoint: string, body: unknown, options?: { signal?: AbortSignal }) =>
    request<T>(endpoint, { method: 'POST', body, signal: options?.signal }),
  put: <T>(endpoint: string, body: unknown, options?: { signal?: AbortSignal }) =>
    request<T>(endpoint, { method: 'PUT', body, signal: options?.signal }),
  patch: <T>(endpoint: string, body: unknown, options?: { signal?: AbortSignal }) =>
    request<T>(endpoint, { method: 'PATCH', body, signal: options?.signal }),
  delete: <T>(endpoint: string, options?: { signal?: AbortSignal }) =>
    request<T>(endpoint, { method: 'DELETE', signal: options?.signal }),
};
