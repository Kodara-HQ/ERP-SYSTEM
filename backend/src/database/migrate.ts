import fs from 'fs';
import path from 'path';
import pg from 'pg';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { translateMigration } from './dialect';
import { DEFAULT_SCHEMA, DEFAULT_SLUG, quoteSchema } from './tenantContext';

const migrationsDir = path.resolve(__dirname, '../../migrations');

function ident(value: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(value)) throw new Error('Database name is not safe to quote.');
  return `"${value}"`;
}

function newClient(database = env.db.name): pg.Client {
  return new pg.Client({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database,
    options: '-c TimeZone=UTC',
  });
}

export async function ensureDatabase(): Promise<void> {
  const client = newClient('postgres');
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [env.db.name]);
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE ${ident(env.db.name)} OWNER ${ident(env.db.user)}`);
    }
  } finally {
    await client.end();
  }
}

/**
 * Platform tables live in their own schema: the register of companies (tenants),
 * the platform operators, and their sessions. Company data never goes here.
 */
async function migratePlatform(client: pg.Client): Promise<void> {
  await client.query('CREATE SCHEMA IF NOT EXISTS platform');
  await client.query(`
    CREATE TABLE IF NOT EXISTS platform.tenants (
      id BIGSERIAL PRIMARY KEY,
      slug VARCHAR(40) NOT NULL UNIQUE,
      schema_name VARCHAR(63) NOT NULL UNIQUE,
      company_name VARCHAR(180) NOT NULL,
      country VARCHAR(80) NULL,
      currency_code CHAR(3) NOT NULL DEFAULT 'USD',
      owner_name VARCHAR(160) NULL,
      owner_email VARCHAR(180) NULL,
      owner_phone VARCHAR(40) NULL,
      plan VARCHAR(20) NOT NULL DEFAULT 'starter',
      status VARCHAR(20) NOT NULL DEFAULT 'provisioning'
        CHECK (status IN ('provisioning', 'trial', 'active', 'suspended', 'failed')),
      trial_ends_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS platform.operators (
      id BIGSERIAL PRIMARY KEY,
      email VARCHAR(180) NOT NULL UNIQUE,
      name VARCHAR(160) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      token_version INT NOT NULL DEFAULT 0,
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      last_login_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // BAJOGO ENTERPRISE was the only company before the platform existed; its tables stay in public.
  await client.query(
    `INSERT INTO platform.tenants (slug, schema_name, company_name, country, currency_code, plan, status)
     VALUES ($1, $2, 'BAJOGO ENTERPRISE', 'Ghana', 'GHS', 'enterprise', 'active')
     ON CONFLICT (slug) DO NOTHING`,
    [DEFAULT_SLUG, DEFAULT_SCHEMA],
  );
}

/** Applies every pending ERP migration to one company's schema. */
async function migrateSchema(client: pg.Client, schema: string): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteSchema(schema)}`);
  await client.query(`SET search_path TO ${quoteSchema(schema)}`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const appliedRows = await client.query('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRows.rows.map((row) => String(row.version)));
  const files = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await client.query('BEGIN');
    try {
      for (const statement of translateMigration(sql)) {
        try {
          await client.query(statement);
        } catch (error) {
          logger.error('Migration statement failed.', {
            schema,
            file,
            statement,
            message: error instanceof Error ? error.message : 'Unknown error',
          });
          throw error;
        }
      }
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    logger.info(`Applied migration ${file} to ${schema}`);
  }
  await client.query(`
    CREATE OR REPLACE FUNCTION bajogo_touch_updated_at() RETURNS trigger AS $$
    BEGIN
      NEW.updated_at = CURRENT_TIMESTAMP;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  const tables = await client.query(
    `SELECT c.table_name FROM information_schema.columns c
     JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = $1 AND c.column_name = 'updated_at' AND t.table_type = 'BASE TABLE'`,
    [schema],
  );
  for (const row of tables.rows) {
    const table = String(row.table_name);
    await client.query(`DROP TRIGGER IF EXISTS ${ident(`touch_${table}`)} ON ${ident(table)}`);
    await client.query(
      `CREATE TRIGGER ${ident(`touch_${table}`)} BEFORE UPDATE ON ${ident(table)}
       FOR EACH ROW EXECUTE FUNCTION bajogo_touch_updated_at()`,
    );
  }
}

/** Creates (or brings up to date) one company's schema. Used when a company registers. */
export async function migrateTenantSchema(schema: string): Promise<void> {
  const client = newClient();
  await client.connect();
  try {
    await migrateSchema(client, schema);
  } finally {
    await client.end();
  }
}

export async function migrate(): Promise<void> {
  const client = newClient();
  await client.connect();
  let schemas: string[] = [];
  try {
    await migratePlatform(client);
    const rows = await client.query(
      `SELECT schema_name FROM platform.tenants WHERE status <> 'failed' ORDER BY (schema_name = $1) DESC, id`,
      [DEFAULT_SCHEMA],
    );
    schemas = rows.rows.map((row) => String(row.schema_name));
    for (const schema of schemas) {
      await migrateSchema(client, schema);
    }
    logger.info(`Database migrations are up to date for ${schemas.length} company schema(s).`);
  } finally {
    await client.end();
  }
  // The public BAJOGO website reads from BAJOGO's own schema.
  const { seedWebsiteContent } = await import('../modules/website/website.seed');
  await seedWebsiteContent();
}

if (require.main === module) {
  ensureDatabase()
    .then(() => migrate())
    .catch((error: unknown) => {
      logger.error('Migration failed.', { message: error instanceof Error ? error.message : 'Unknown error' });
      process.exitCode = 1;
    })
    .finally(async () => {
      const { pool } = await import('./pool');
      await pool.end();
    });
}
