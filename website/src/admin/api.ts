export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Admin requests: always fresh, with the session cookie and the header that marks them as from this page. */
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Site-Client', 'web');
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, { ...options, headers, credentials: 'include', cache: 'no-store' });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/v1/admin/auth/me' && path !== '/v1/admin/auth/login') {
      window.dispatchEvent(new Event('site-admin-signed-out'));
    }
    throw new ApiError(response.status, payload?.error?.message ?? 'The request could not be completed.', payload?.error?.code);
  }
  return payload as T;
}
