import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { trustedProxies } from './config/proxies';
import { env } from './config/env';
import { checkDatabase } from './database/pool';
import { errorHandler } from './middleware/errorHandler';
import { adminAuthRouter } from './website/admin.routes';
import { websitePublicRouter, websiteRouter } from './website/website.routes';

/**
 * The BAJOGO ENTERPRISE website's own server: the public site's content, its enquiry and job
 * application forms, and the admin that edits it. It shares no code, database or sign-in with the ERP.
 */
export function createApp() {
  const app = express();
  app.set('trust proxy', trustedProxies(env.trustProxy));
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  const smallJson = express.json({ limit: '1mb' });
  const uploadJson = express.json({ limit: '12mb' });
  app.use((req, res, next) => (/\/(media|images|applications)\/?$/.test(req.path) ? uploadJson : smallJson)(req, res, next));
  app.use(cookieParser());

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      await checkDatabase();
      res.json({ status: 'ok' });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/v1/public/website', websitePublicRouter);
  app.use('/api/v1/admin/auth', adminAuthRouter);
  app.use('/api/v1/website', websiteRouter);
  // Search engines ask for these at the site root.
  app.get('/sitemap.xml', (req, _res, next) => { req.url = '/sitemap.xml'; websitePublicRouter(req, _res, next); });
  app.get('/robots.txt', (req, _res, next) => { req.url = '/robots.txt'; websitePublicRouter(req, _res, next); });

  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Not found.', code: 'NOT_FOUND' } });
  });
  app.use(errorHandler);
  return app;
}
