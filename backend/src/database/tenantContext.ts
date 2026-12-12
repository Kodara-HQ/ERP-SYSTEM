import { AsyncLocalStorage } from 'async_hooks';

/**
 * Each company on the platform keeps its ERP tables in its own PostgreSQL schema.
 * The schema for the current request (or job) is carried here; the pool sets
 * search_path from it on every connection it hands out, so services keep their
 * unqualified SQL and can never read another company's tables.
 */
export interface TenantContext {
  id: number;
  slug: string;
  schema: string;
}

/** BAJOGO ENTERPRISE, the first company, keeps the original tables in the public schema. */
export const DEFAULT_SCHEMA = 'public';
export const DEFAULT_SLUG = 'bajogo';

const storage = new AsyncLocalStorage<TenantContext>();

export function currentTenant(): TenantContext | undefined {
  return storage.getStore();
}

export function currentSchema(): string {
  return storage.getStore()?.schema ?? DEFAULT_SCHEMA;
}

export function runInTenant<T>(tenant: TenantContext, fn: () => T): T {
  return storage.run(tenant, fn);
}

export function isSafeSchema(value: string): boolean {
  return /^[a-z_][a-z0-9_]{0,62}$/.test(value);
}

export function quoteSchema(value: string): string {
  if (!isSafeSchema(value)) throw new Error('Schema name is not safe to quote.');
  return `"${value}"`;
}
