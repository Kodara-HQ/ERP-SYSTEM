import { pool } from '../database/pool';
import { logger } from '../utils/logger';
import { seedWebsiteContent } from '../website/website.seed';

/** Fills a new website with BAJOGO's starting content. Content already edited is left alone. */
seedWebsiteContent()
  .then(async () => {
    logger.info('Website content is in place.');
    await pool.end();
  })
  .catch((error: Error) => {
    logger.error('Seeding failed.', { message: error.message });
    process.exit(1);
  });
