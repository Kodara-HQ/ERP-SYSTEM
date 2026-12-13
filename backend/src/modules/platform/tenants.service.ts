import type { RowDataPacket } from '../../database/rows';
import { env } from '../../config/env';
import { platformDb, pool } from '../../database/pool';
import { execute, query, queryOne } from '../../database/query';
import { migrateTenantSchema } from '../../database/migrate';
import { seedFoundation, seedOrganisation } from '../../database/seed';
import { DEFAULT_SCHEMA, quoteSchema, runInTenant, type TenantContext } from '../../database/tenantContext';
import { findTemplate, saveEnabledModules } from '../../services/modules';
import { HttpError } from '../../utils/httpError';
import { hashPassword } from '../../utils/password';
import { logger } from '../../utils/logger';

export type TenantStatus = 'provisioning' | 'trial' | 'active' | 'suspended' | 'failed';

export interface TenantRecord {
  id: number;
  slug: string;
  schema: string;
  companyName: string;
  country: string | null;
  currencyCode: string;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  plan: string;
  /** Industry template chosen at sign-up. Null for BAJOGO and companies from before templates. */
  industry: string | null;
  status: TenantStatus;
  trialEndsAt: string | null;
  createdAt: string;
}

/** Plans shown on the pricing page. Limits are shown to customers; billing is not charged yet. */
export const plans = [
  {
    code: 'starter',
    name: 'Starter',
    priceMonthly: 29,
    description: 'For small teams putting HR and approvals in one place.',
    features: ['Up to 25 employees', 'HR, leave and attendance', 'Approval workflows', 'Payroll with PAYE and SSNIT', 'Email support'],
  },
  {
    code: 'business',
    name: 'Business',
    priceMonthly: 79,
    description: 'For growing companies running purchasing, stock and the books.',
    features: ['Up to 150 employees', 'Everything in Starter', 'Procurement and inventory', 'Finance ledger and budgets', 'Legal and operations registers', 'Priority support'],
    highlighted: true,
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    priceMonthly: null,
    description: 'For groups with several branches and divisions.',
    features: ['Unlimited employees', 'Everything in Business', 'Farm and field operations', 'Multiple branches and divisions', 'Dedicated onboarding', 'Service-level agreement'],
  },
] as const;

/** Workspace codes that would collide with pages or sound official. */
const RESERVED = new Set([
  'admin', 'api', 'app', 'auth', 'billing', 'dashboard', 'demo', 'help', 'login', 'mail', 'operator', 'platform',
  'pricing', 'public', 'register', 'root', 'signin', 'signup', 'status', 'support', 'system', 'test', 'www',
]);

export const WORKSPACE_PATTERN = /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;

function mapTenant(row: RowDataPacket): TenantRecord {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    schema: String(row.schema_name),
    companyName: String(row.company_name),
    country: row.country ?? null,
    currencyCode: String(row.currency_code),
    ownerName: row.owner_name ?? null,
    ownerEmail: row.owner_email ?? null,
    ownerPhone: row.owner_phone ?? null,
    plan: String(row.plan),
    industry: row.industry ? String(row.industry) : null,
    status: String(row.status) as TenantStatus,
    trialEndsAt: row.trial_ends_at ? String(row.trial_ends_at) : null,
    createdAt: String(row.created_at),
  };
}

const CACHE_MS = 30_000;
const cache = new Map<string, { tenant: TenantRecord | null; at: number }>();

export function clearTenantCache(): void {
  cache.clear();
}

export async function findTenant(slug: string): Promise<TenantRecord | null> {
  const key = slug.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.tenant;
  const row = await queryOne<RowDataPacket>(platformDb, 'SELECT * FROM platform.tenants WHERE slug = ?', [key]);
  const tenant = row ? mapTenant(row) : null;
  cache.set(key, { tenant, at: Date.now() });
  return tenant;
}

export function tenantContext(tenant: TenantRecord): TenantContext {
  return { id: tenant.id, slug: tenant.slug, schema: tenant.schema };
}

export function trialDaysLeft(tenant: TenantRecord): number | null {
  if (tenant.status !== 'trial' || !tenant.trialEndsAt) return null;
  const ms = new Date(`${tenant.trialEndsAt.replace(' ', 'T')}Z`).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

/** The reason a company's workspace cannot be used right now, or null when it can. */
export function tenantBlock(tenant: TenantRecord): HttpError | null {
  if (tenant.status === 'suspended') {
    return new HttpError(403, 'This workspace has been suspended. Contact support to restore access.', 'WORKSPACE_SUSPENDED');
  }
  if (tenant.status === 'provisioning' || tenant.status === 'failed') {
    return new HttpError(409, 'This workspace is still being set up. Try again in a minute.', 'WORKSPACE_NOT_READY');
  }
  if (tenant.status === 'trial' && trialDaysLeft(tenant) === 0) {
    return new HttpError(402, 'The free trial for this workspace has ended. Choose a plan to continue.', 'TRIAL_ENDED');
  }
  return null;
}

export async function workspaceAvailable(slug: string): Promise<{ available: boolean; reason: string | null }> {
  const value = slug.trim().toLowerCase();
  if (!WORKSPACE_PATTERN.test(value)) {
    return { available: false, reason: 'Use 3 to 40 lowercase letters, numbers, or hyphens, starting with a letter.' };
  }
  if (RESERVED.has(value)) return { available: false, reason: 'That workspace code is reserved.' };
  const existing = await queryOne<RowDataPacket>(platformDb, 'SELECT id FROM platform.tenants WHERE slug = ?', [value]);
  return existing ? { available: false, reason: 'That workspace code is already taken.' } : { available: true, reason: null };
}

export interface RegistrationInput {
  companyName: string;
  workspace: string;
  country: string;
  currencyCode: string;
  timezone: string;
  plan: string;
  /** Industry template: which modules, departments and positions the company starts with. */
  template: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string | null;
  password: string;
}

function referencePrefix(companyName: string): string {
  const letters = companyName.toUpperCase().replace(/[^A-Z]/g, '');
  return (letters.slice(0, 3) || 'ERP').padEnd(3, 'X');
}

/**
 * Registers a company: a platform row, its own schema with every ERP table,
 * the standard organisation and role catalogue, and the owner's administrator
 * account. On any failure the schema and row are removed so the code can be reused.
 */
export async function registerCompany(input: RegistrationInput): Promise<{ tenant: TenantRecord; ownerUserId: number }> {
  const slug = input.workspace.trim().toLowerCase();
  const check = await workspaceAvailable(slug);
  if (!check.available) throw new HttpError(409, check.reason ?? 'That workspace code is not available.', 'WORKSPACE_TAKEN');

  const schema = `t_${slug.replace(/-/g, '_')}`;
  let tenantId: number;
  try {
    const inserted = await execute(
      platformDb,
      `INSERT INTO platform.tenants (slug, schema_name, company_name, country, currency_code, owner_name, owner_email, owner_phone, plan, industry, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'provisioning')`,
      [slug, schema, input.companyName, input.country, input.currencyCode, input.ownerName, input.ownerEmail, input.ownerPhone ?? null, input.plan, input.template],
    );
    tenantId = inserted.insertId;
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new HttpError(409, 'That workspace code is already taken.', 'WORKSPACE_TAKEN');
    }
    throw error;
  }
  const context: TenantContext = { id: tenantId, slug, schema };

  try {
    await migrateTenantSchema(schema);
    const ownerUserId = await runInTenant(context, async () => {
      await seedFoundation({
        legalName: input.companyName,
        prefix: referencePrefix(input.companyName),
        currencyCode: input.currencyCode,
        timezone: input.timezone,
        website: false,
      });
      const template = findTemplate(input.template) ?? findTemplate('services')!;
      await seedOrganisation({ website: false, departments: template.departments, farm: template.modules.includes('farm') });
      await saveEnabledModules(pool, template.modules, null);
      return createOwner(input);
    });
    await execute(
      platformDb,
      `UPDATE platform.tenants
       SET status = 'trial', trial_ends_at = CURRENT_TIMESTAMP + (? * INTERVAL '1 day'), updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [env.platform.trialDays, tenantId],
    );
    clearTenantCache();
    const tenant = await findTenant(slug);
    logger.info('Company registered.', { workspace: slug });
    return { tenant: tenant!, ownerUserId };
  } catch (error) {
    logger.error('Company registration failed; removing its schema.', {
      workspace: slug,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    if (schema !== DEFAULT_SCHEMA) {
      await platformDb.query(`DROP SCHEMA IF EXISTS ${quoteSchema(schema)} CASCADE`).catch(() => undefined);
    }
    await execute(platformDb, 'DELETE FROM platform.tenants WHERE id = ?', [tenantId]).catch(() => undefined);
    clearTenantCache();
    throw error;
  }
}

/** The person who registers becomes the company's system administrator and sets up everyone else. */
async function createOwner(input: RegistrationInput): Promise<number> {
  const email = input.ownerEmail.trim().toLowerCase();
  const username = email.length <= 60 ? email : email.split('@')[0].slice(0, 60);
  const role = await queryOne<RowDataPacket>(pool, 'SELECT id FROM roles WHERE code = ?', ['SYSTEM_ADMINISTRATOR']);
  if (!role) throw new Error('SYSTEM_ADMINISTRATOR role is missing from the new workspace.');
  const passwordHash = await hashPassword(input.password);
  const result = await execute(
    pool,
    `INSERT INTO users (username, email, password_hash, status, must_change_password, password_changed_at)
     VALUES (?, ?, ?, 'active', 0, UTC_TIMESTAMP(3))`,
    [username, email, passwordHash],
  );
  await execute(pool, `INSERT INTO user_roles (user_id, role_id, scope_type) VALUES (?, ?, 'global')`, [result.insertId, role.id]);
  return result.insertId;
}

/** Companies that background jobs should run for. */
export async function runnableTenants(): Promise<TenantRecord[]> {
  const rows = await query<RowDataPacket[]>(
    platformDb,
    `SELECT * FROM platform.tenants WHERE status IN ('trial', 'active') ORDER BY id`,
  );
  return rows.map(mapTenant).filter((tenant) => !tenantBlock(tenant));
}

export async function listTenants(): Promise<Array<TenantRecord & { trialDaysLeft: number | null; users: number; employees: number }>> {
  const rows = await query<RowDataPacket[]>(platformDb, 'SELECT * FROM platform.tenants ORDER BY created_at DESC');
  const tenants = rows.map(mapTenant);
  const result = [];
  for (const tenant of tenants) {
    let users = 0;
    let employees = 0;
    if (tenant.status !== 'provisioning' && tenant.status !== 'failed') {
      const counts = await queryOne<RowDataPacket>(
        platformDb,
        `SELECT (SELECT COUNT(*) FROM ${quoteSchema(tenant.schema)}.users) AS users,
                (SELECT COUNT(*) FROM ${quoteSchema(tenant.schema)}.employees) AS employees`,
      ).catch(() => null);
      users = Number(counts?.users ?? 0);
      employees = Number(counts?.employees ?? 0);
    }
    result.push({ ...tenant, trialDaysLeft: trialDaysLeft(tenant), users, employees });
  }
  return result;
}

export async function updateTenant(
  id: number,
  input: { status?: 'trial' | 'active' | 'suspended'; plan?: string; extendTrialDays?: number },
): Promise<TenantRecord> {
  const current = await queryOne<RowDataPacket>(platformDb, 'SELECT * FROM platform.tenants WHERE id = ?', [id]);
  if (!current) throw new HttpError(404, 'Company not found.', 'NOT_FOUND');
  if (input.status) {
    await execute(platformDb, 'UPDATE platform.tenants SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [input.status, id]);
  }
  if (input.plan) {
    await execute(platformDb, 'UPDATE platform.tenants SET plan = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [input.plan, id]);
  }
  if (input.extendTrialDays) {
    await execute(
      platformDb,
      `UPDATE platform.tenants
       SET trial_ends_at = GREATEST(COALESCE(trial_ends_at, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP) + (? * INTERVAL '1 day'),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [input.extendTrialDays, id],
    );
  }
  clearTenantCache();
  const row = await queryOne<RowDataPacket>(platformDb, 'SELECT * FROM platform.tenants WHERE id = ?', [id]);
  return mapTenant(row!);
}
