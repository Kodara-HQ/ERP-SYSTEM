import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { pool } from '../database/pool';
import { execute, queryOne } from '../database/query';
import type { RowDataPacket } from '../database/rows';
import { asyncRoute } from '../middleware/asyncHandler';
import { clearAdminCookie, issueAdminToken, requireAdmin, setAdminCookie } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { requestMeta, writeAudit } from '../services/auditService';
import { HttpError } from '../utils/httpError';
import { hashPassword, verifyPassword } from '../utils/password';

export const adminAuthRouter = Router();

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 1000 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many sign-in attempts. Try again later.', code: 'RATE_LIMITED' } },
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(180),
  password: z.string().min(1).max(200),
});

const passwordSchema = z.string().min(12, 'Use at least 12 characters.').max(200)
  .regex(/[A-Z]/, 'Add an upper-case letter.').regex(/[a-z]/, 'Add a lower-case letter.').regex(/[0-9]/, 'Add a digit.');

adminAuthRouter.post('/login', loginLimit, validate({ body: loginSchema }), asyncRoute(async (req, res) => {
  if (req.get('x-site-client') !== 'web') throw new HttpError(403, 'This request was rejected.', 'CSRF_REJECTED');
  const row = await queryOne<RowDataPacket>(
    pool,
    `SELECT id, email, name, password_hash, token_version FROM website_admins WHERE email = ? AND status = 'active'`,
    [req.body.email],
  );
  // The same answer and roughly the same time for an unknown email and a wrong password.
  const valid = await verifyPassword(req.body.password, row ? String(row.password_hash) : '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinval');
  if (!row || !valid) throw new HttpError(401, 'The email or password is not correct.', 'INVALID_CREDENTIALS');
  await execute(pool, 'UPDATE website_admins SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
  await writeAudit(pool, { userId: Number(row.id), action: 'admin.login', module: 'auth', entityType: 'website_admin', entityId: Number(row.id), ...requestMeta(req) });
  setAdminCookie(res, issueAdminToken({ id: Number(row.id), tokenVersion: Number(row.token_version) }));
  res.json({ data: { id: Number(row.id), email: String(row.email), name: String(row.name) } });
}));

adminAuthRouter.post('/logout', (_req, res) => {
  clearAdminCookie(res);
  res.json({ data: { signedOut: true } });
});

adminAuthRouter.get('/me', requireAdmin, (req, res) => {
  res.json({ data: req.admin });
});

adminAuthRouter.post('/password', requireAdmin, validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }) }), asyncRoute(async (req, res) => {
  const row = await queryOne<RowDataPacket>(pool, 'SELECT password_hash, token_version FROM website_admins WHERE id = ?', [req.admin!.id]);
  if (!row || !(await verifyPassword(req.body.currentPassword, String(row.password_hash)))) {
    throw new HttpError(422, 'The current password is not correct.', 'INVALID_PASSWORD');
  }
  const tokenVersion = Number(row.token_version) + 1;
  await execute(pool, 'UPDATE website_admins SET password_hash = ?, token_version = ? WHERE id = ?', [await hashPassword(req.body.newPassword), tokenVersion, req.admin!.id]);
  await writeAudit(pool, { userId: req.admin!.id, action: 'admin.password', module: 'auth', entityType: 'website_admin', entityId: req.admin!.id, ...requestMeta(req) });
  // Signing in again elsewhere is required; this browser keeps a fresh session.
  setAdminCookie(res, issueAdminToken({ id: req.admin!.id, tokenVersion }));
  res.json({ data: { changed: true } });
}));
