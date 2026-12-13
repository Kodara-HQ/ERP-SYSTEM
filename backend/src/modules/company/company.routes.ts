import { Router } from 'express';
import { asyncRoute } from '../../middleware/asyncHandler';
import { requireAuth, requirePermission } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import { z } from 'zod';
import { pool } from '../../database/pool';
import { requestMeta, writeAudit } from '../../services/auditService';
import { availableModules, enabledModules, saveEnabledModules, MODULE_CODES } from '../../services/modules';
import { companyUpdateSchema } from '../organisation/organisation.schema';
import { getCompany, updateCompany } from './company.service';

export const companyRouter = Router();

companyRouter.get('/', requireAuth, requirePermission('company.view'), asyncRoute(async (_req, res) => {
  res.json({ data: await getCompany() });
}));

companyRouter.put('/', requireAuth, requirePermission('company.edit'), validate({ body: companyUpdateSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await updateCompany(req.body, { userId: req.auth!.userId, ...requestMeta(req) }) });
}));

/** The company's optional modules, with whether each is switched on. */
companyRouter.get('/modules', requireAuth, requirePermission('company.view'), asyncRoute(async (_req, res) => {
  const enabled = await enabledModules();
  res.json({ data: availableModules().map((item) => ({ code: item.code, name: item.name, description: item.description, enabled: enabled.includes(item.code) })) });
}));

const modulesSchema = z.object({ modules: z.array(z.enum(MODULE_CODES as [string, ...string[]])).max(MODULE_CODES.length) });

companyRouter.put('/modules', requireAuth, requirePermission('company.modules'), validate({ body: modulesSchema }), asyncRoute(async (req, res) => {
  const previous = await enabledModules();
  const next = await saveEnabledModules(pool, req.body.modules, req.auth!.userId);
  await writeAudit(pool, {
    userId: req.auth!.userId, action: 'company.modules', module: 'company', entityType: 'system_settings', entityId: 'enabled_modules',
    previousValue: { modules: previous }, newValue: { modules: next }, ...requestMeta(req),
  });
  const enabled = new Set(next);
  res.json({ data: availableModules().map((item) => ({ code: item.code, name: item.name, description: item.description, enabled: enabled.has(item.code) })) });
}));
