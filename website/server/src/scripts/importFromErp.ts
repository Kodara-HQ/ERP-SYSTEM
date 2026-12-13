import pg from 'pg';
import { env } from '../config/env';

/**
 * Copies the website's content out of the ERP database into this website's own database, once,
 * when the two are separated. The ERP database is only read.
 *
 *   ERP_DB_NAME=bajogo_erp npm run import-erp -w website/server
 *
 * ERP_DB_HOST, ERP_DB_PORT, ERP_DB_USER and ERP_DB_PASSWORD default to this website's own DB_* values.
 * The website database must be migrated and still empty (run it before "npm run seed"). Pass --replace
 * to empty it first.
 */
const tables = [
  'website_settings',
  'website_media',
  'website_blocks',
  'website_items',
  'website_products',
  'website_product_images',
  'website_articles',
  'website_gallery',
  'website_vacancies',
  'website_applications',
  'website_enquiries',
];

function setting(name: string, fallback: string): string {
  return (process.env[`ERP_${name}`] ?? '').trim() || fallback;
}

function client(database: string, host: string, port: number, user: string, password: string): pg.Client {
  return new pg.Client({ host, port, user, password, database, options: '-c TimeZone=UTC' });
}

async function columns(db: pg.Client, table: string): Promise<string[]> {
  const result = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return result.rows.map((row) => String(row.column_name));
}

async function main() {
  const erpName = setting('DB_NAME', '');
  if (!erpName || !/^[A-Za-z0-9_]+$/.test(erpName)) throw new Error('Set ERP_DB_NAME to the ERP database, for example ERP_DB_NAME=bajogo_erp.');
  if (erpName === env.db.name) throw new Error('ERP_DB_NAME is this website\'s own database. Point it at the ERP database.');
  const source = client(erpName, setting('DB_HOST', env.db.host), Number(setting('DB_PORT', String(env.db.port))), setting('DB_USER', env.db.user), setting('DB_PASSWORD', env.db.password));
  const target = client(env.db.name, env.db.host, env.db.port, env.db.user, env.db.password);
  await source.connect();
  await target.connect();
  try {
    const replace = process.argv.includes('--replace');
    const existing = Number((await target.query('SELECT (SELECT COUNT(*) FROM website_products) + (SELECT COUNT(*) FROM website_blocks) AS n')).rows[0].n);
    if (existing > 0 && !replace) throw new Error('The website database already has content. Pass --replace to empty it and copy again.');

    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await target.query('BEGIN');
    if (replace) await target.query(`TRUNCATE ${[...tables].reverse().join(', ')} RESTART IDENTITY CASCADE`);

    for (const table of tables) {
      const here = await columns(target, table);
      const there = new Set(await columns(source, table));
      const shared = here.filter((column) => there.has(column));
      if (shared.length === 0) continue;
      const list = shared.map((column) => `"${column}"`).join(', ');
      const rows = (await source.query(`SELECT ${list} FROM ${table} ORDER BY 1`)).rows;
      for (const row of rows) {
        const values = shared.map((column) => {
          const value = row[column];
          // JSON columns come back parsed; write them back as JSON text.
          return value !== null && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value) ? JSON.stringify(value) : value;
        });
        await target.query(`INSERT INTO ${table} (${list}) VALUES (${shared.map((_, index) => `$${index + 1}`).join(', ')})`, values);
      }
      if (here.includes('id') && table !== 'website_settings') {
        await target.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`);
      }
      console.log(`${table}: ${rows.length} row(s)`);
    }

    // The company name and any contact details that were only kept on the ERP's company record.
    const company = (await source.query('SELECT legal_name, trading_name, phone, email, address_line, city, country FROM companies ORDER BY id LIMIT 1')).rows[0];
    if (company) {
      await target.query(
        `UPDATE website_settings SET
           legal_name = COALESCE($1, legal_name), trading_name = COALESCE($2, trading_name),
           phone = COALESCE(NULLIF(phone, ''), $3), email = COALESCE(NULLIF(email, ''), $4),
           address_line = COALESCE(NULLIF(address_line, ''), $5), city = COALESCE(NULLIF(city, ''), $6), country = COALESCE(NULLIF(country, ''), $7)
         WHERE id = 1`,
        [company.legal_name, company.trading_name, company.phone, company.email, company.address_line, company.city, company.country],
      );
    }
    await target.query('COMMIT');
    await source.query('COMMIT');
    console.log('Website content copied. The ERP database was not changed.');
  } catch (error) {
    await target.query('ROLLBACK').catch(() => undefined);
    await source.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await source.end();
    await target.end();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
