import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { DEFAULT_SLUG, runInTenant } from '../database/tenantContext';
import { findTenant, tenantBlock, tenantContext } from '../modules/platform/tenants.service';
import { HttpError } from '../utils/httpError';
import { verifyAccessToken } from '../utils/tokens';
import { ACCESS_COOKIE } from './authenticate';

/** Remembers which company workspace this browser signed in to, so a session can be renewed. */
export const WORKSPACE_COOKIE = 'bajogo_ws';

const BODY_WORKSPACE_ROUTES = /^\/api\/v1\/auth\/(login|forgot-password|reset-password(\/check)?)$/;

export function setWorkspaceCookie(res: Response, slug: string): void {
  res.cookie(WORKSPACE_COOKIE, slug, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api',
    maxAge: env.jwt.refreshTtlDays * 24 * 60 * 60 * 1000,
  });
}

function tokenWorkspace(req: Request): string | undefined {
  const header = req.get('authorization');
  const bearer = header?.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const token = bearer || (typeof req.cookies?.[ACCESS_COOKIE] === 'string' ? req.cookies[ACCESS_COOKIE] : '');
  if (!token) return undefined;
  try {
    return verifyAccessToken(token).tn ?? DEFAULT_SLUG;
  } catch {
    return undefined;
  }
}

/**
 * Picks the company for this request and runs the rest of it inside that
 * company's schema. Order: the workspace typed on the sign-in form, the
 * workspace in a valid access token, the remembered workspace cookie, then
 * BAJOGO (which also serves the public BAJOGO website).
 */
export async function resolveTenant(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const path = req.path;
    if (path.startsWith('/api/v1/platform') || path === '/api/v1/health' || path.startsWith('/api/docs')) {
      next();
      return;
    }
    let slug: string;
    if (path.startsWith('/api/v1/public/website')) {
      slug = DEFAULT_SLUG;
    } else {
      const typed = BODY_WORKSPACE_ROUTES.test(path) && typeof req.body?.workspace === 'string' ? req.body.workspace.trim().toLowerCase() : '';
      const remembered = typeof req.cookies?.[WORKSPACE_COOKIE] === 'string' ? req.cookies[WORKSPACE_COOKIE] : '';
      slug = typed || tokenWorkspace(req) || remembered || DEFAULT_SLUG;
    }
    const tenant = await findTenant(slug);
    if (!tenant) throw new HttpError(404, 'No workspace uses that code. Check it and try again.', 'WORKSPACE_NOT_FOUND');
    const block = tenantBlock(tenant);
    if (block && !path.endsWith('/auth/logout')) throw block;
    runInTenant(tenantContext(tenant), () => next());
  } catch (error) {
    next(error);
  }
}
