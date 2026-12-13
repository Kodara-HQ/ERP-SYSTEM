import { randomBytes } from 'crypto';
import { pool } from '../database/pool';
import { execute, queryOne } from '../database/query';
import type { RowDataPacket } from '../database/rows';
import { hashPassword } from '../utils/password';

/**
 * Creates a website admin, or gives an existing one a new password:
 *   npm run admin -w website/server -- --email you@example.com --name "Your Name"
 * The password is printed once. Change it after signing in.
 */
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim() || 'Website admin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Give an email: --email you@example.com');
  const password = `${randomBytes(12).toString('base64url')}A1`;
  const hash = await hashPassword(password);
  const existing = await queryOne<RowDataPacket>(pool, 'SELECT id FROM website_admins WHERE email = ?', [email]);
  if (existing) {
    await execute(pool, `UPDATE website_admins SET password_hash = ?, token_version = token_version + 1, status = 'active' WHERE id = ?`, [hash, existing.id]);
    console.log(`Website admin ${email} has a new password.`);
  } else {
    await execute(pool, 'INSERT INTO website_admins (email, name, password_hash) VALUES (?, ?, ?)', [email, name, hash]);
    console.log(`Website admin ${email} created.`);
  }
  console.log(`Temporary password (shown once): ${password}`);
  await pool.end();
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
