import config from '../vitest.config';

/** Builds the website test database once per run. The test settings are set here too, because this runs before them. */
export default async function setup(): Promise<void> {
  Object.assign(process.env, (config as { test: { env: Record<string, string> } }).test.env);
  const { ensureDatabase, migrate } = await import('../src/database/migrate');
  await ensureDatabase();
  await migrate();
}
