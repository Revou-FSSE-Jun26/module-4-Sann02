import { ApiError } from './errors';

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  params?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

export interface ApiResult<T> {
  data: T;
  meta?: Record<string, number>;
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/** Client Components register what a 401 does (clear token, go to /login). */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

const FALLBACK_BASE_URL = 'http://localhost:5000';

export function getBaseUrl(): string {
  const isServer = typeof window === 'undefined';
  const url = isServer ? process.env.API_BASE_URL : process.env.NEXT_PUBLIC_API_BASE_URL;
  return (url || process.env.NEXT_PUBLIC_API_BASE_URL || FALLBACK_BASE_URL).replace(/\/+$/, '');
}

function buildQuery(params: ApiOptions['params']): string {
  if (!params) return '';
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Flask returns { error: "text" } or { error: { field: "text" } }. */
function errorMessage(payload: unknown, status: number): string {
  const error = (payload as { error?: unknown } | null)?.error;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    return Object.entries(error as Record<string, unknown>)
      .map(([field, text]) => `${field}: ${Array.isArray(text) ? text.join(' ') : String(text)}`)
      .join('; ');
  }
  return `Request failed (${status})`;
}

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}${path}${buildQuery(options.params)}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'Cannot reach the server');
  }

  const payload = await response.json().catch(() => null);
  if (response.status === 401 && unauthorizedHandler && options.token) unauthorizedHandler();
  if (!response.ok) throw new ApiError(response.status, errorMessage(payload, response.status));
  return { data: payload?.data as T, meta: payload?.meta };
}

export async function apiClient<T>(path: string, options: ApiOptions = {}): Promise<T> {
  return (await apiRequest<T>(path, options)).data;
}
