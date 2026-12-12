import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { platformDb } from '../src/database/pool';
import { quoteSchema } from '../src/database/tenantContext';
import { clearTenantCache } from '../src/modules/platform/tenants.service';
import { auth, closePool, createAccount, login, resetDatabase, testPassword } from './helpers';

const app = createApp();
const password = 'Registered12345';

async function dropTestTenants() {
  const rows = (await platformDb.query(`SELECT schema_name FROM platform.tenants WHERE slug LIKE 'zz-%'`))[0] as Array<{ schema_name: string }>;
  for (const row of rows) await platformDb.query(`DROP SCHEMA IF EXISTS ${quoteSchema(row.schema_name)} CASCADE`);
  await platformDb.query(`DELETE FROM platform.tenants WHERE slug LIKE 'zz-%'`);
  clearTenantCache();
}

function register(workspace: string, companyName: string, email: string) {
  return request(app).post('/api/v1/platform/register').set('X-BAJOGO-Client', 'web').send({
    companyName,
    workspace,
    country: 'Ghana',
    currencyCode: 'GHS',
    timezone: 'Africa/Accra',
    plan: 'business',
    ownerName: 'Owner Person',
    ownerEmail: email,
    password,
    acceptTerms: true,
  });
}

async function signIn(workspace: string, username: string, secret = password) {
  const response = await request(app).post('/api/v1/auth/login').send({ workspace, username, password: secret });
  expect(response.status).toBe(200);
  return response.body.data.accessToken as string;
}

beforeAll(async () => {
  await resetDatabase();
  await dropTestTenants();
}, 180_000);

afterAll(async () => {
  await dropTestTenants();
  await closePool();
});

describe('companies registering on the platform', () => {
  it('gives each company its own workspace, data and sessions', async () => {
    const first = await register('zz-acme', 'Acme Trading Ltd', 'owner@acme.test');
    expect(first.status).toBe(201);
    expect(first.body.data.workspace).toBe('zz-acme');
    const second = await register('zz-globex', 'Globex Farms', 'owner@globex.test');
    expect(second.status).toBe(201);

    const taken = await register('zz-acme', 'Another Acme', 'other@acme.test');
    expect(taken.status).toBe(409);

    const acme = await signIn('zz-acme', 'owner@acme.test');
    const globex = await signIn('zz-globex', 'owner@globex.test');

    const acmeCompany = await request(app).get('/api/v1/company').set(auth(acme));
    expect(acmeCompany.status).toBe(200);
    expect(JSON.stringify(acmeCompany.body.data)).toContain('Acme Trading Ltd');

    const globexCompany = await request(app).get('/api/v1/company').set(auth(globex));
    expect(JSON.stringify(globexCompany.body.data)).toContain('Globex Farms');
    expect(JSON.stringify(globexCompany.body.data)).not.toContain('Acme');

    // Users created in one company are invisible to the other.
    const roles = await request(app).get('/api/v1/roles').set(auth(acme));
    const hrRole = roles.body.data.find((role: { code: string }) => role.code === 'HR_OFFICER' || role.code === 'HR_MANAGER');
    const created = await request(app).post('/api/v1/users').set(auth(acme)).set('X-BAJOGO-Client', 'web').send({
      username: 'acme.hr',
      email: 'hr@acme.test',
      password: 'Temporary12345',
      role: { roleId: hrRole.id, scopeType: 'global', reason: 'First HR account.' },
    });
    expect(created.status).toBe(201);
    const acmeUsers = await request(app).get('/api/v1/users').set(auth(acme));
    const globexUsers = await request(app).get('/api/v1/users').set(auth(globex));
    expect(acmeUsers.body.data.map((user: { username: string }) => user.username)).toContain('acme.hr');
    expect(globexUsers.body.data.map((user: { username: string }) => user.username)).not.toContain('acme.hr');

    // A session cannot be carried into another workspace.
    const crossed = await request(app).post('/api/v1/auth/login').send({ workspace: 'zz-globex', username: 'owner@acme.test', password });
    expect(crossed.status).toBe(401);
  }, 240_000);

  it('keeps BAJOGO on its original tables when no workspace is given', async () => {
    await createAccount('bajogo.admin', 'SYSTEM_ADMINISTRATOR');
    const token = await login(app, 'bajogo.admin');
    const me = await request(app).get('/api/v1/auth/me').set(auth(token));
    expect(me.status).toBe(200);
    const bajogo = await signIn('bajogo', 'bajogo.admin', testPassword);
    expect((await request(app).get('/api/v1/auth/me').set(auth(bajogo))).status).toBe(200);
    const elsewhere = await request(app).post('/api/v1/auth/login').send({ workspace: 'zz-acme', username: 'bajogo.admin', password: 'TestPassword1' });
    expect(elsewhere.status).toBe(401);
  });

  it('blocks a suspended workspace and an unknown one', async () => {
    await platformDb.query(`UPDATE platform.tenants SET status = 'suspended' WHERE slug = 'zz-globex'`);
    clearTenantCache();
    const suspended = await request(app).post('/api/v1/auth/login').send({ workspace: 'zz-globex', username: 'owner@globex.test', password });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('WORKSPACE_SUSPENDED');
    const unknown = await request(app).post('/api/v1/auth/login').send({ workspace: 'zz-nobody', username: 'x', password });
    expect(unknown.status).toBe(404);
    const lookup = await request(app).get('/api/v1/platform/workspaces/zz-acme');
    expect(lookup.body.data).toMatchObject({ companyName: 'Acme Trading Ltd', status: 'trial' });
  });
});
