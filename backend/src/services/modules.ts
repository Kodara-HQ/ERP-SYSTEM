import type { NextFunction, Request, Response } from 'express';
import { pool, type Db } from '../database/pool';
import { query } from '../database/query';
import type { RowDataPacket } from '../database/rows';
import { currentSchema, currentTenant, DEFAULT_SLUG } from '../database/tenantContext';
import { HttpError } from '../utils/httpError';

/**
 * Optional parts of the ERP that a company switches on or off. People, organisation, approvals, leave,
 * attendance, reports and administration are always on. A switched-off module disappears from the menu
 * and dashboards, and its API answers 403 MODULE_OFF. Its data is kept, so switching it back on restores it.
 */
export interface ModuleInfo {
  code: string;
  name: string;
  description: string;
  /** Department workspaces the module uses. A workspace closes when no enabled module uses it. */
  workspaces: string[];
  /** API paths under /api/v1 that belong to the module. */
  apiPrefixes: string[];
  /** Only BAJOGO runs its public website from the ERP. */
  bajogoOnly?: boolean;
}

export const moduleCatalog: ModuleInfo[] = [
  { code: 'payroll', name: 'Payroll', description: 'Monthly payroll with Ghana PAYE and SSNIT, payslips for staff.', workspaces: [], apiPrefixes: ['/payroll'] },
  { code: 'finance', name: 'Finance and accounting', description: 'Ledger, payments, budgets, customer invoices and financial reports.', workspaces: ['finance'], apiPrefixes: ['/finance'] },
  { code: 'procurement', name: 'Procurement', description: 'Purchase requisitions, purchase orders, suppliers and goods received.', workspaces: ['procurement'], apiPrefixes: ['/procurement'] },
  { code: 'inventory', name: 'Stock and stores', description: 'Stock items, stores, stock movements and stock reports.', workspaces: ['inventory'], apiPrefixes: ['/inventory'] },
  { code: 'operations', name: 'Daily operations', description: 'Operational activities, tasks and issues for the operations team.', workspaces: ['operations'], apiPrefixes: ['/operations'] },
  { code: 'farm', name: 'Farm and haulage', description: 'Farms, crops, harvests, farm inputs and equipment, haulage trips and vehicles.', workspaces: ['operations'], apiPrefixes: ['/farm'] },
  { code: 'legal', name: 'Legal affairs', description: 'Contracts and legal documents, legal requests and legal risks.', workspaces: ['legal'], apiPrefixes: ['/legal'] },
];

export const MODULE_CODES = moduleCatalog.map((item) => item.code);

/** Modules a company may switch on. The public website is offered to BAJOGO only. */
export function availableModules(slug = currentTenant()?.slug ?? DEFAULT_SLUG): ModuleInfo[] {
  return moduleCatalog.filter((item) => !item.bajogoOnly || slug === DEFAULT_SLUG);
}

export interface IndustryTemplate {
  code: string;
  name: string;
  description: string;
  modules: string[];
  /** Seeded department codes from the catalogue. Their positions come with them. */
  departments: string[];
}

const coreDepartments = ['EXEC', 'HR', 'FIN', 'OPS'];

export const industryTemplates: IndustryTemplate[] = [
  {
    code: 'services',
    name: 'Services and non-profits',
    description: 'Consultancies, agencies, schools, clinics and NGOs: people, payroll, spending and the books.',
    modules: ['payroll', 'finance', 'procurement'],
    departments: [...coreDepartments],
  },
  {
    code: 'trading',
    name: 'Trading and distribution',
    description: 'Wholesale, retail and distribution: purchasing, stores and dispatch on top of people and the books.',
    modules: ['payroll', 'finance', 'procurement', 'inventory', 'operations'],
    departments: [...coreDepartments, 'OPS-PROC', 'OPS-STORES', 'OPS-LOAD'],
  },
  {
    code: 'manufacturing',
    name: 'Manufacturing and processing',
    description: 'Factories and processors: raw materials, stores, production and quality control.',
    modules: ['payroll', 'finance', 'procurement', 'inventory', 'operations'],
    departments: [...coreDepartments, 'OPS-PROC', 'OPS-STORES', 'OPS-PROCESS'],
  },
  {
    code: 'agriculture',
    name: 'Agriculture and agribusiness',
    description: 'Farms and agribusiness: farm operations, harvests, haulage, stores and processing.',
    modules: ['payroll', 'finance', 'procurement', 'inventory', 'operations', 'farm'],
    departments: [...coreDepartments, 'OPS-PROC', 'OPS-STORES', 'OPS-LOAD', 'OPS-HAUL', 'OPS-PROCESS'],
  },
  {
    code: 'complete',
    name: 'Everything',
    description: 'Every module and the full department structure. Switch off what you do not use later.',
    modules: ['payroll', 'finance', 'procurement', 'inventory', 'operations', 'farm', 'legal'],
    departments: [...coreDepartments, 'OPS-PROC', 'OPS-STORES', 'OPS-LOAD', 'OPS-HAUL', 'OPS-PROCESS', 'LEG', 'ITM', 'ITM-IT', 'ITM-MKT'],
  },
];

export const TEMPLATE_CODES = industryTemplates.map((item) => item.code) as [string, ...string[]];

export function findTemplate(code: string): IndustryTemplate | undefined {
  return industryTemplates.find((item) => item.code === code);
}

/** Positions that only make sense on a farm. They are seeded only with the farm module. */
export const farmPositions = new Set(['HARVEST-SUPERVISOR', 'TRACTOR-OPERATOR', 'FARM-SUPERVISOR']);

const SETTING_KEY = 'enabled_modules';
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; codes: string[] }>();

function cleanList(value: unknown): string[] | null {
  let parsed = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  return MODULE_CODES.filter((code) => parsed.includes(code));
}

/**
 * The current company's enabled modules. A company with no setting (BAJOGO, and companies that
 * registered before modules existed) has every module it is offered.
 */
export async function enabledModules(db: Db = pool): Promise<string[]> {
  const schema = currentSchema();
  const hit = cache.get(schema);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.codes;
  const rows = await query<RowDataPacket[]>(db, 'SELECT setting_value FROM system_settings WHERE setting_key = ?', [SETTING_KEY]);
  const offered = availableModules().map((item) => item.code);
  const stored = rows.length ? cleanList(rows[0].setting_value) : null;
  const codes = (stored ?? offered).filter((code) => offered.includes(code));
  cache.set(schema, { at: Date.now(), codes });
  return codes;
}

export async function moduleEnabled(code: string): Promise<boolean> {
  return (await enabledModules()).includes(code);
}

/** Stores the company's modules. Unknown codes and modules the company is not offered are dropped. */
export async function saveEnabledModules(db: Db, codes: string[], userId: number | null): Promise<string[]> {
  const offered = availableModules().map((item) => item.code);
  const clean = MODULE_CODES.filter((code) => codes.includes(code) && offered.includes(code));
  await db.query(
    `INSERT INTO system_settings (setting_key, setting_value, updated_by) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [SETTING_KEY, JSON.stringify(clean), userId],
  );
  cache.delete(currentSchema());
  return clean;
}

export function clearModuleCache(): void {
  cache.clear();
}

/** Workspaces that no enabled module uses. Workspaces no module claims (HR, people, administration) never close. */
export function closedWorkspaces(enabled: string[]): string[] {
  const claimed = new Set(moduleCatalog.flatMap((item) => item.workspaces));
  const open = new Set(moduleCatalog.filter((item) => enabled.includes(item.code)).flatMap((item) => item.workspaces));
  return [...claimed].filter((code) => !open.has(code));
}

export function moduleForPath(path: string): string | null {
  for (const item of moduleCatalog) {
    if (item.apiPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return item.code;
  }
  return null;
}

/** Mounted on /api/v1. Answers 403 for any route of a module the company has switched off. */
export function moduleGate(req: Request, _res: Response, next: NextFunction): void {
  const code = moduleForPath(req.path);
  if (!code) {
    next();
    return;
  }
  enabledModules()
    .then((codes) => {
      if (codes.includes(code)) {
        next();
        return;
      }
      const name = moduleCatalog.find((item) => item.code === code)?.name ?? code;
      next(new HttpError(403, `${name} is switched off for this company. An administrator can switch it on under Modules.`, 'MODULE_OFF'));
    })
    .catch(next);
}
