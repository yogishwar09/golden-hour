/**
 * The HTTP client.
 *
 * One axios instance, one place that knows about the token, and one place that
 * turns an API error envelope into a message worth showing a user. Nothing
 * else in the app touches axios directly.
 */

import axios, { AxiosError, type AxiosInstance } from 'axios';

/** In development Vite proxies `/api`, so a relative base is correct. */
/** A trailing slash would turn every path into `//api/...`, so it is trimmed. */
export const BASE_URL = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

const TOKEN_KEY = 'sas.accessToken';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    // Private browsing or blocked storage: the session simply will not persist.
    return null;
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* Storage is unavailable; the in-memory session still works. */
  }
}

export const api: AxiosInstance = axios.create({
  baseURL: `${BASE_URL}/api`,
  // Render's free tier sleeps when idle and takes up to a minute to wake. A
  // 15-second limit made every first visit fail with "took too long", so the
  // limit covers a cold start instead.
  timeout: 60_000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Called when the server rejects our token, so the app can sign out cleanly. */
let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

/** Statuses a sleeping or starting server answers with before it is ready. */
const WAKING_STATUSES = new Set([502, 503, 504]);
const MAX_WAKE_RETRIES = 4;

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ error?: { code?: string; message?: string } }>) => {
    // While the host wakes the API it answers 502/503 (often without CORS
    // headers, which the browser reports as a network error). Retry a few
    // times with a pause rather than showing an error on the first try.
    const config = error.config as (typeof error.config & { __wakeRetries?: number }) | undefined;
    const status = error.response?.status;
    // A 502/503/504 from the host means the request never reached the API, so
    // any request is safe to resend. A dropped connection is ambiguous: only
    // reads and sign-in are resent then, so an SOS can never be raised twice.
    const method = (config?.method ?? 'get').toLowerCase();
    const safeToResend = method === 'get' || (config?.url ?? '').startsWith('/auth/');
    const waking =
      (status !== undefined && WAKING_STATUSES.has(status)) ||
      (!error.response && error.code !== 'ECONNABORTED' && safeToResend);
    if (config && waking && (config.__wakeRetries ?? 0) < MAX_WAKE_RETRIES) {
      config.__wakeRetries = (config.__wakeRetries ?? 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, 3_000 * config.__wakeRetries!));
      return api.request(config);
    }

    // A 401 on the session check is expected while signed out; anywhere else it
    // means the token has expired or been revoked.
    const isAuthProbe = error.config?.url?.includes('/auth/me');
    if (error.response?.status === 401 && !isAuthProbe) {
      storeToken(null);
      onUnauthorized?.();
    }
    return Promise.reject(error);
  },
);

export interface FieldIssue {
  field: string;
  message: string;
}

/** A human-readable message for any failure, including network-level ones. */
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const envelope = (error.response?.data as { error?: { message?: string } } | undefined)?.error;
    if (envelope?.message) return envelope.message;
    if (error.code === 'ECONNABORTED')
      return 'The server is still starting up. Please wait a moment and try again.';
    if (!error.response)
      return 'Cannot reach the server. It may be starting up — try again in a minute.';
    if (WAKING_STATUSES.has(error.response.status))
      return 'The server is starting up. Please try again in a minute.';
    return `Request failed (${error.response.status}).`;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

/** Field-level validation problems, for highlighting individual inputs. */
export function fieldIssues(error: unknown): FieldIssue[] {
  if (!axios.isAxiosError(error)) return [];
  const details = (error.response?.data as { error?: { details?: unknown } } | undefined)?.error
    ?.details;
  if (!Array.isArray(details)) return [];
  return details.filter(
    (item): item is FieldIssue =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as FieldIssue).field === 'string' &&
      typeof (item as FieldIssue).message === 'string',
  );
}

/**
 * Wakes a sleeping API as soon as the page opens, so it is usually ready by the
 * time someone has typed their password. Failures are ignored on purpose.
 */
export function warmUpServer(): void {
  fetch(`${BASE_URL}/api/health`, { method: 'GET', mode: 'no-cors' }).catch(() => undefined);
}
