import fs from 'fs';
import path from 'path';
import pg from 'pg';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { translateMigration } from './dialect';

const migrationsDir = path.resolve(__dirname, '../../migrations');

function newClient(database = env.db.name): pg.Client {
  return new pg.Client({ host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password, database, options: '-c TimeZone=UTC' });
}

/** Creates the website database if it does not exist yet (needs a role that may create databases). */
export async function ensureDatabase(): Promise<void> {
  const client = newClient('postgres');
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [env.db.name]);
    if (existing.rowCount === 0) await client.query(`CREATE DATABASE "${env.db.name}"`);
  } finally {
    await client.end();
  }
}

export async function migrate(): Promise<void> {
  const client = newClient();
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    const applied = new Set((await client.query('SELECT version FROM schema_migrations')).rows.map((row) => String(row.version)));
    for (const file of fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        for (const statement of translateMigration(sql)) await client.query(statement);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        logger.error('Migration failed.', { file, message: error instanceof Error ? error.message : 'Unknown error' });
        throw error;
      }
      logger.info(`Applied migration ${file}`);
    }
    await client.query(`
      CREATE OR REPLACE FUNCTION website_touch_updated_at() RETURNS trigger AS $$
      BEGIN NEW.updated_at = CURRENT_TIMESTAMP; RETURN NEW; END;
      $$ LANGUAGE plpgsql`);
    const tables = await client.query(
      `SELECT c.table_name FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
       WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND t.table_type = 'BASE TABLE'`,
    );
    for (const row of tables.rows) {
      const table = String(row.table_name);
      await client.query(`DROP TRIGGER IF EXISTS "touch_${table}" ON "${table}"`);
      await client.query(`CREATE TRIGGER "touch_${table}" BEFORE UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION website_touch_updated_at()`);
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  (async () => {
    await ensureDatabase().catch((error: Error) => logger.info('Could not create the database; it may already exist.', { message: error.message }));
    await migrate();
    logger.info('Website database is up to date. For a new site run "npm run seed"; to bring content over from the ERP run "npm run import-erp".');
    process.exit(0);
  })().catch((error: Error) => {
    logger.error('Migration failed.', { message: error.message });
    process.exit(1);
  });
}
