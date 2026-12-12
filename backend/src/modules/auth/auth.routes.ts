import { Router } from 'express';
import { ACCESS_COOKIE, authContextFromToken, requireAuth } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import { requestMeta } from '../../services/auditService';
import { HttpError } from '../../utils/httpError';
import { REFRESH_COOKIE, changePassword, clearAuthCookies, login, logout, publicProfile, refresh, setAuthCookies } from './auth.service';
import { changePasswordSchema, forgotPasswordSchema, loginSchema, resetPasswordSchema, resetTokenSchema } from './auth.schema';
import { setWorkspaceCookie } from '../../middleware/tenant';
import { currentTenant, DEFAULT_SLUG } from '../../database/tenantContext';
import { checkResetToken, completePasswordReset, requestPasswordReset, resetMethod } from './passwordReset.service';

export const authRouter = Router();

/** Tells the sign-in page how a forgotten password is handled (emailed link, or an administrator). */
authRouter.get('/password-reset', (_req, res) => {
  res.json({ data: { method: resetMethod() } });
});

authRouter.post('/forgot-password', validate({ body: forgotPasswordSchema }), async (req, res, next) => {
  try {
    res.json({ data: await requestPasswordReset(req.body.identifier, requestMeta(req)) });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/reset-password/check', validate({ body: resetTokenSchema }), async (req, res, next) => {
  try {
    res.json({ data: await checkResetToken(req.body.token) });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/reset-password', validate({ body: resetPasswordSchema }), async (req, res, next) => {
  try {
    res.json({ data: await completePasswordReset(req.body.token, req.body.newPassword, requestMeta(req)) });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/login', validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const meta = requestMeta(req);
    const tokens = await login({
      username: req.body.username,
      password: req.body.password,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    setWorkspaceCookie(res, currentTenant()?.slug ?? DEFAULT_SLUG);
    res.json({ data: { accessToken: tokens.accessToken, expiresIn: 15 * 60 } });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE];
    if (typeof refreshToken !== 'string' || refreshToken.length < 20) {
      throw new HttpError(401, 'Your session has expired. Sign in again.', 'SESSION_EXPIRED');
    }
    const meta = requestMeta(req);
    const tokens = await refresh({ refreshToken, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.json({ data: { accessToken: tokens.accessToken } });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await logout(req.auth!, requestMeta(req));
    clearAuthCookies(res);
    res.json({ data: { signedOut: true } });
  } catch (error) {
    next(error);
  }
});

/**
 * Opening the ERP: returns the signed-in user in one request. Uses the access cookie when it is still
 * valid, otherwise renews the session from the refresh cookie. Replaces the me → refresh → me sequence,
 * which cost three round trips to the server every time the ERP was opened after a short break.
 */
authRouter.post('/session', async (req, res, next) => {
  try {
    if (req.get('x-bajogo-client') !== 'web') throw new HttpError(403, 'This request was rejected.', 'CSRF_REJECTED');
    const accessToken = req.cookies?.[ACCESS_COOKIE];
    let auth = typeof accessToken === 'string' && accessToken ? await authContextFromToken(accessToken).catch(() => null) : null;
    if (!auth) {
      const refreshToken = req.cookies?.[REFRESH_COOKIE];
      if (typeof refreshToken !== 'string' || refreshToken.length < 20) {
        throw new HttpError(401, 'Your session has expired. Sign in again.', 'SESSION_EXPIRED');
      }
      const meta = requestMeta(req);
      const tokens = await refresh({ refreshToken, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
      setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
      auth = await authContextFromToken(tokens.accessToken);
    }
    res.json({ data: await publicProfile(auth) });
  } catch (error) {
    next(error);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    res.json({ data: await publicProfile(req.auth!) });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/change-password', requireAuth, validate({ body: changePasswordSchema }), async (req, res, next) => {
  try {
    const tokens = await changePassword(req.auth!, req.body, requestMeta(req));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.json({ data: { changed: true, accessToken: tokens.accessToken } });
  } catch (error) {
    next(error);
  }
});
