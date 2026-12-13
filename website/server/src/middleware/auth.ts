import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { pool } from '../database/pool';
import { queryOne } from '../database/query';
import type { RowDataPacket } from '../database/rows';
import { HttpError } from '../utils/httpError';

export interface SiteAdmin {
  id: number;
  email: string;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      admin?: SiteAdmin;
    }
  }
}

export const ADMIN_COOKIE = 'site_admin';
const AUDIENCE = 'website-admin';

/** Every website admin may edit, publish and answer enquiries and applications: the site has one team. */
export const ADMIN_PERMISSIONS = ['website.view', 'website.edit', 'website.publish', 'website.enquiries'];

export function issueAdminToken(admin: { id: number; tokenVersion: number }): string {
  return jwt.sign({ sub: String(admin.id), tv: admin.tokenVersion }, env.jwtSecret, {
    audience: AUDIENCE,
    expiresIn: `${env.sessionHours}h`,
  });
}

export function setAdminCookie(res: Response, token: string): void {
  res.cookie(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'strict',
    path: '/api',
    maxAge: env.sessionHours * 3600 * 1000,
  });
}

export function clearAdminCookie(res: Response): void {
  res.clearCookie(ADMIN_COOKIE, { httpOnly: true, secure: env.isProduction, sameSite: 'strict', path: '/api' });
}

async function adminFromToken(token: string): Promise<SiteAdmin | null> {
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, env.jwtSecret, { audience: AUDIENCE }) as jwt.JwtPayload;
  } catch {
    return null;
  }
  const row = await queryOne<RowDataPacket>(
    pool,
    `SELECT id, email, name, token_version FROM website_admins WHERE id = ? AND status = 'active'`,
    [Number(claims.sub)],
  );
  if (!row || Number(row.token_version) !== Number(claims.tv)) return null;
  return { id: Number(row.id), email: String(row.email), name: String(row.name) };
}

/**
 * Admin routes need a valid session cookie. Requests that change something must also carry the
 * X-Site-Client header, which a page on another site cannot add, so a forged form post is refused.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.get('x-site-client') !== 'web') {
    next(new HttpError(403, 'This request was rejected.', 'CSRF_REJECTED'));
    return;
  }
  const token = req.cookies?.[ADMIN_COOKIE] as string | undefined;
  if (!token) {
    next(new HttpError(401, 'Sign in to the website admin.', 'UNAUTHENTICATED'));
    return;
  }
  adminFromToken(token)
    .then((admin) => {
      if (!admin) {
        next(new HttpError(401, 'Your session has ended. Sign in again.', 'UNAUTHENTICATED'));
        return;
      }
      req.admin = admin;
      next();
    })
    .catch(next);
}
