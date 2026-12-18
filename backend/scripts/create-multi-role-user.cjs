#!/usr/bin/env node
/*
 * Creates one sign-in that holds several business roles, so the company owner (or a tester) can look at
 * the ERP as each position. Run from the backend folder:
 *
 *   node scripts/create-multi-role-user.cjs <schema> <username> <email> <password-file> <ROLE_CODE,...>
 *
 * The temporary password is generated here and written only to <password-file> (mode 600); it is never
 * printed. The account must change it at first sign-in. The System Administrator role is refused:
 * a technical administrator loses business authority, so it would hide the CEO's view.
 */
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

async function main() {
  const [schema, username, email, passwordFile, roleList] = process.argv.slice(2);
  if (!schema || !username || !email || !passwordFile || !roleList) {
    throw new Error('Usage: create-multi-role-user.cjs <schema> <username> <email> <password-file> <ROLE_CODE,...>');
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Invalid schema name.');
  const roles = roleList.split(',').map((code) => code.trim()).filter(Boolean);
  if (roles.includes('SYSTEM_ADMINISTRATOR')) throw new Error('Leave out SYSTEM_ADMINISTRATOR: it removes business authority.');
  if (fs.existsSync(passwordFile)) throw new Error(`${passwordFile} already exists; move it away first.`);

  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  await client.connect();
  try {
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('BEGIN');
    const taken = await client.query('SELECT id FROM users WHERE username = $1 OR email = $2', [username, email]);
    if (taken.rowCount) throw new Error('That username or email is already used in this company.');
    const found = await client.query('SELECT id, code FROM roles WHERE code = ANY($1)', [roles]);
    const missing = roles.filter((code) => !found.rows.some((row) => row.code === code));
    if (missing.length) throw new Error(`Unknown roles: ${missing.join(', ')}`);

    // 16 random characters with an upper, a lower, a digit and a symbol, to pass the password rules.
    const password = `${crypto.randomBytes(12).toString('base64url')}-Aa9`;
    const hash = await bcrypt.hash(password, Number(process.env.BCRYPT_ROUNDS || 12));
    const user = await client.query(
      `INSERT INTO users (employee_id, username, email, password_hash, status, must_change_password, password_changed_at)
       VALUES (NULL, $1, $2, $3, 'active', 1, NOW()) RETURNING id`,
      [username, email, hash],
    );
    const userId = user.rows[0].id;
    for (const role of found.rows) {
      await client.query(`INSERT INTO user_roles (user_id, role_id, scope_type, scope_id, assigned_by) VALUES ($1, $2, 'global', NULL, NULL)`, [userId, role.id]);
    }
    await client.query(
      `INSERT INTO audit_logs (user_id, action, module, entity_type, entity_id, previous_value, new_value, ip_address, user_agent)
       VALUES (NULL, 'user.create', 'users', 'user', $1, NULL, $2, NULL, 'create-multi-role-user script')`,
      [userId, JSON.stringify({ username, email, roles })],
    );
    fs.writeFileSync(passwordFile, `${password}\n`, { mode: 0o600, flag: 'wx' });
    await client.query('COMMIT');
    console.log(`Created ${username} (id ${userId}) in ${schema} with roles ${found.rows.map((row) => row.code).join(', ')}.`);
    console.log(`Temporary password written to ${passwordFile}. It must be changed at first sign-in.`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (fs.existsSync(passwordFile)) fs.unlinkSync(passwordFile);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => { console.error(error.message); process.exit(1); });
