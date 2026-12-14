// In production this must point at the deployed backend (set VITE_API_BASE_URL at build time) -
// the localhost fallback only works for local dev, where the backend runs on :4000.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown, public retryAfterSeconds?: number) {
    super(message);
  }
}

export const SESSION_EXPIRED_EVENT = 'kuisoko:session-expired';

export async function apiFetch<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  // Skip forcing JSON content-type for FormData bodies (file uploads) - the browser
  // needs to set its own multipart boundary.
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    // Rate-limited responses carry how long to wait before trying again - surfaced so a lockout
    // screen (e.g. too many login attempts) can tell the user an actual time instead of just
    // "try again later".
    const retryAfterHeader = response.headers.get('Retry-After');
    const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : undefined;
    // A signed-in request rejected as unauthenticated means the session itself has ended
    // (password changed elsewhere, account deactivated, token expired). AppContext listens for
    // this and signs the browser out, instead of leaving a stale "logged in" UI that fails
    // every request.
    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(response.status, data?.error ?? 'Something went wrong.', data, retryAfterSeconds);
  }
  return data as T;
}
