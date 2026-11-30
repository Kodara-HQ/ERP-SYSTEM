export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

declare global {
  interface Window { __bajogoPrefetch?: Record<string, Promise<unknown>> }
}

const STORAGE_PREFIX = 'bajogo-site:';
const KEEP_FOR_MS = 24 * 60 * 60 * 1000; // a visit within a day shows the last copy at once
const FRESH_FOR_MS = 60 * 1000; // within a visit, data under a minute old is not fetched again

const memory = new Map<string, { data: unknown; at: number }>();
const inFlight = new Map<string, Promise<unknown>>();

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, { ...options, headers });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, payload?.error?.message ?? 'The request could not be completed.');
  }
  return payload as T;
}

function readStored(path: string): { data: unknown; at: number } | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + path);
    if (!raw) return null;
    const entry = JSON.parse(raw) as { data: unknown; at: number };
    return Date.now() - entry.at < KEEP_FOR_MS ? entry : null;
  } catch {
    return null;
  }
}

function remember(path: string, data: unknown): void {
  const entry = { data, at: Date.now() };
  memory.set(path, entry);
  try {
    localStorage.setItem(STORAGE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // Storage full or blocked (private window): the in-memory copy is enough.
  }
}

/** Fetches and remembers a public read, sharing one request between callers. */
function load<T>(path: string): Promise<T> {
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const early = window.__bajogoPrefetch?.[path];
  if (early) delete window.__bajogoPrefetch![path];
  const promise = (early ? early.then((data) => data ?? request<T>(path)) : request<T>(path))
    .then((data) => {
      remember(path, data);
      return data as T;
    })
    .finally(() => inFlight.delete(path));
  inFlight.set(path, promise);
  return promise;
}

/**
 * Website data. Reads (GET) come back at once from this visit or the last one, and are refreshed
 * quietly in the background so the next page view has the latest copy. Form submissions go straight through.
 */
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  if (method !== 'GET') return request<T>(path, options);

  const cached = memory.get(path) ?? readStored(path);
  if (cached) {
    if (Date.now() - cached.at > FRESH_FOR_MS) load<T>(path).catch(() => undefined);
    memory.set(path, cached);
    return cached.data as T;
  }
  return load<T>(path);
}
