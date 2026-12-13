import { Router, type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { RowDataPacket } from '../../database/rows';
import { env } from '../../config/env';
import { platformDb, pool } from '../../database/pool';
import { execute, queryOne } from '../../database/query';
import { runInTenant } from '../../database/tenantContext';
import { validate } from '../../middleware/validate';
import { setWorkspaceCookie } from '../../middleware/tenant';
import { requestMeta, writeAudit } from '../../services/auditService';
import { industryTemplates, moduleCatalog, TEMPLATE_CODES } from '../../services/modules';
import { HttpError } from '../../utils/httpError';
import { verifyPassword } from '../../utils/password';
import { passwordSchema, workspaceSchema } from '../auth/auth.schema';
import { issueSession, setAuthCookies } from '../auth/auth.service';
import {
  findTenant,
  listTenants,
  plans,
  registerCompany,
  tenantBlock,
  tenantContext,
  trialDaysLeft,
  updateTenant,
  workspaceAvailable,
} from './tenants.service';

export const platformRouter = Router();

const registerSchema = z.object({
  companyName: z.string().trim().min(2, 'Enter the company name.').max(180),
  workspace: workspaceSchema,
  country: z.string().trim().min(2).max(80),
  currencyCode: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code.'),
  timezone: z.string().trim().min(1).max(64).default('UTC'),
  plan: z.enum(['starter', 'business', 'enterprise']).default('business'),
  template: z.enum(TEMPLATE_CODES).default('services'),
  ownerName: z.string().trim().min(2, 'Enter your name.').max(160),
  ownerEmail: z.string().trim().toLowerCase().email('Enter a valid work email.').max(180),
  ownerPhone: z.string().trim().max(40).optional().nullable(),
  password: passwordSchema,
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Accept the terms to continue.' }) }),
});

/** Product name, trial length and plans for the marketing and registration pages. */
platformRouter.get('/info', (_req, res) => {
  const modules = moduleCatalog.filter((item) => !item.bajogoOnly).map(({ code, name, description }) => ({ code, name, description }));
  res.json({ data: { name: env.platform.name, trialDays: env.platform.trialDays, plans, modules, templates: industryTemplates.map(({ code, name, description, modules: codes }) => ({ code, name, description, modules: codes })) } });
});

platformRouter.get('/workspaces/:slug/available', async (req, res, next) => {
  try {
    res.json({ data: await workspaceAvailable(String(req.params.slug)) });
  } catch (error) {
    next(error);
  }
});

/** Lets the sign-in page show which company a workspace code belongs to. */
platformRouter.get('/workspaces/:slug', async (req, res, next) => {
  try {
    const tenant = await findTenant(String(req.params.slug));
    if (!tenant || tenant.status === 'provisioning' || tenant.status === 'failed') {
      throw new HttpError(404, 'No workspace uses that code.', 'WORKSPACE_NOT_FOUND');
    }
    const block = tenantBlock(tenant);
    res.json({
      data: {
        slug: tenant.slug,
        companyName: tenant.companyName,
        status: tenant.status,
        trialDaysLeft: trialDaysLeft(tenant),
        blocked: block ? { code: block.code, message: block.message } : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

platformRouter.post('/register', validate({ body: registerSchema }), async (req, res, next) => {
  try {
    if (req.get('x-bajogo-client') !== 'web') throw new HttpError(403, 'This request was rejected.', 'CSRF_REJECTED');
    const { tenant, ownerUserId } = await registerCompany(req.body);
    const meta = requestMeta(req);
    const tokens = await runInTenant(tenantContext(tenant), async () => {
      await writeAudit(pool, {
        userId: ownerUserId,
        action: 'platform.register',
        module: 'auth',
        entityType: 'user',
        entityId: ownerUserId,
        newValue: { workspace: tenant.slug, plan: tenant.plan, template: tenant.industry },
        ...meta,
      }).catch(() => undefined);
      return issueSession({ userId: ownerUserId, tokenVersion: 0, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
    });
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    setWorkspaceCookie(res, tenant.slug);
    res.status(201).json({ data: { workspace: tenant.slug, companyName: tenant.companyName, trialEndsAt: tenant.trialEndsAt } });
  } catch (error) {
    next(error);
  }
});

/* ---------- Platform operators: the people who run the service, not company staff ---------- */

const OPERATOR_COOKIE = 'platform_access';
const OPERATOR_TTL_SECONDS = 8 * 60 * 60;

interface OperatorClaims { sub: number; tv: number }

function signOperator(claims: OperatorClaims): string {
  return jwt.sign(claims, env.jwt.accessSecret, { expiresIn: OPERATOR_TTL_SECONDS, issuer: 'bajogo-erp', audience: 'platform-operator' });
}

async function requireOperator(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = typeof req.cookies?.[OPERATOR_COOKIE] === 'string' ? req.cookies[OPERATOR_COOKIE] : '';
    if (!token) throw new HttpError(401, 'Sign in as a platform operator.', 'UNAUTHENTICATED');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-bajogo-client') !== 'web') {
      throw new HttpError(403, 'This request was rejected.', 'CSRF_REJECTED');
    }
    let claims: jwt.JwtPayload;
    try {
      claims = jwt.verify(token, env.jwt.accessSecret, { issuer: 'bajogo-erp', audience: 'platform-operator' }) as jwt.JwtPayload;
    } catch {
      throw new HttpError(401, 'Your operator session has expired.', 'INVALID_TOKEN');
    }
    const operator = await queryOne<RowDataPacket>(platformDb, 'SELECT id, email, name, token_version, status FROM platform.operators WHERE id = ?', [Number(claims.sub)]);
    if (!operator || operator.status !== 'active' || Number(operator.token_version) !== Number(claims.tv)) {
      throw new HttpError(401, 'Your operator session is no longer valid.', 'SESSION_REVOKED');
    }
    res.locals.operator = { id: Number(operator.id), email: String(operator.email), name: String(operator.name) };
    next();
  } catch (error) {
    next(error);
  }
}

const operatorLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(180),
  password: z.string().min(1).max(128),
});

platformRouter.post('/operator/login', validate({ body: operatorLoginSchema }), async (req, res, next) => {
  try {
    const operator = await queryOne<RowDataPacket>(platformDb, 'SELECT id, password_hash, token_version, status FROM platform.operators WHERE email = ?', [req.body.email]);
    const valid = operator && operator.status === 'active' && (await verifyPassword(req.body.password, String(operator.password_hash)));
    if (!valid) throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    await execute(platformDb, 'UPDATE platform.operators SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [operator.id]);
    res.cookie(OPERATOR_COOKIE, signOperator({ sub: Number(operator.id), tv: Number(operator.token_version) }), {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: 'strict',
      path: '/api/v1/platform',
      maxAge: OPERATOR_TTL_SECONDS * 1000,
    });
    res.json({ data: { signedIn: true } });
  } catch (error) {
    next(error);
  }
});

platformRouter.post('/operator/logout', (_req, res) => {
  res.clearCookie(OPERATOR_COOKIE, { path: '/api/v1/platform' });
  res.json({ data: { signedOut: true } });
});

platformRouter.get('/operator/me', requireOperator, (_req, res) => {
  res.json({ data: res.locals.operator });
});

platformRouter.get('/operator/tenants', requireOperator, async (_req, res, next) => {
  try {
    res.json({ data: await listTenants() });
  } catch (error) {
    next(error);
  }
});

const tenantUpdateSchema = z.object({
  status: z.enum(['trial', 'active', 'suspended']).optional(),
  plan: z.enum(['starter', 'business', 'enterprise']).optional(),
  extendTrialDays: z.number().int().min(1).max(365).optional(),
});

platformRouter.patch('/operator/tenants/:id', requireOperator, validate({ body: tenantUpdateSchema }), async (req, res, next) => {
  try {
    res.json({ data: await updateTenant(Number(req.params.id), req.body) });
  } catch (error) {
    next(error);
  }
});
