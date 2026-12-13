import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';

createApp().listen(env.port, env.host, () => {
  logger.info(`BAJOGO website server listening on ${env.host}:${env.port}`);
});
