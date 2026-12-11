import { handle as demoHandle } from './demo/mock';

export const TOKEN_KEY = 'sihgem.token';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// En local se usa el proxy de Vite (`/api`). En GitHub Pages se configura
// VITE_API_URL apuntando a una API pública (por ejemplo https://mi-api.com/api).
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

// La demostración pública de GitHub Pages no puede ejecutar la API ni la base
// de datos: con VITE_DEMO_MODE=true las peticiones se resuelven en el navegador.
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export const rawFetch = (path: string, init?: RequestInit): Promise<Response> =>
  DEMO_MODE ? demoHandle(init?.method ?? 'GET', path, init) : fetch(`${API_BASE}${path}`, init);


export const getToken = (): string | null => {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setToken = (token: string | null): void => {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
};

const notifyUnauthorized = () => {
  window.dispatchEvent(new CustomEvent('sihgem:unauthorized'));
};

const parseError = async (response: Response): Promise<ApiError> => {
  let message = `Error ${response.status}`;
  let details: unknown;
  try {
    const data = await response.json();
    if (typeof data?.message === 'string') message = data.message;
    if (Array.isArray(data?.errors) && data.errors.length) {
      message = data.errors
        .map((item: { message?: string }) => item?.message)
        .filter(Boolean)
        .join(' · ');
    }
    details = data;
  } catch {
    try {
      const text = await response.text();
      if (text) message = text.slice(0, 240);
    } catch {
      /* sin cuerpo */
    }
  }
  if (response.status === 401) {
    setToken(null);
    notifyUnauthorized();
  }
  return new ApiError(response.status, message, details);
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await rawFetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return (await response.text()) as T;
  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export async function downloadFile(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await rawFetch(path, { headers });
  if (!response.ok) throw await parseError(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '' || value === false) return;
    search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : '';
};
