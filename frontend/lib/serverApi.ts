import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

import { apiClient, type ApiOptions } from './apiClient';
import { isApiError } from './errors';
import { TOKEN_COOKIE } from './session';

export async function getServerToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(TOKEN_COOKIE)?.value ?? null;
}

/**
 * apiClient for Server Components: token from the cookie, 401 redirects to /login,
 * 404/403 render the not-found page. Any other error bubbles to the error boundary.
 */
export async function serverApi<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = await getServerToken();
  if (!token) redirect('/login');
  try {
    return await apiClient<T>(path, { ...options, token });
  } catch (error) {
    if (isApiError(error) && error.statusCode === 401) redirect('/login');
    if (isApiError(error) && (error.statusCode === 404 || error.statusCode === 403)) notFound();
    throw error;
  }
}
