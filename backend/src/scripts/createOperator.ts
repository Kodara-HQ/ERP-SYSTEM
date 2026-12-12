/**
 * Creates or resets a platform operator: the person who runs the SaaS service
 * and can see registered companies, extend trials and suspend workspaces.
 *
 *   npm run operator -w backend -- --email you@example.com --name "Your Name"
 *
 * The password is generated and printed once.
 */
import { randomBytes } from 'crypto';
import { platformDb, pool } from '../database/pool';
import { execute } from '../database/query';
import { hashPassword } from '../utils/password';

function arg(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? String(process.argv[index + 1] ?? '').trim() : '';
}

async function main(): Promise<void> {
  const email = arg('email').toLowerCase();
  const name = arg('name') || email;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Pass --email with a valid address.');
  const password = randomBytes(15).toString('base64url');
  await execute(
    platformDb,
    `INSERT INTO platform.operators (email, name, password_hash) VALUES (?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash,
       token_version = platform.operators.token_version + 1, status = 'active'`,
    [email, name, await hashPassword(password)],
  );
  process.stdout.write(`Platform operator ${email} is ready.\nPassword (shown once): ${password}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
