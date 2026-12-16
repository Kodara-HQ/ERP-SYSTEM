import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { auth, closePool, createAccount, login, resetDatabase } from './helpers';
import { pool } from '../src/database/pool';
import { execute, queryOne } from '../src/database/query';
import type { RowDataPacket } from '../src/database/rows';

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closePool();
});

/** Links an account to a new employee in its own department, so its department workspaces apply. */
async function place(admin: string, hr: string, userId: number, name: string) {
  const branch = await request(app).post('/api/v1/organisation/branches').set(auth(admin)).send({ code: `B-${name}`, name });
  const department = await request(app).post('/api/v1/organisation/departments').set(auth(admin)).send({ code: `D-${name}`, name });
  const position = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({ code: `P-${name}`, title: name, departmentId: department.body.data.id });
  const employee = await request(app).post('/api/v1/employees').set(auth(hr)).send({
    firstName: 'Test', lastName: name, employmentType: 'permanent',
    departmentId: department.body.data.id, positionId: position.body.data.id, branchId: branch.body.data.id, assignmentStartDate: '2026-01-15',
  });
  expect(employee.status).toBe(201);
  const linked = await request(app).patch(`/api/v1/users/${userId}`).set(auth(admin)).send({ employeeId: employee.body.data.id });
  expect(linked.status).toBe(200);
}

describe('Role dashboards', () => {
  it('gives the CEO, finance, operations and HR the figures their dashboards draw', async () => {
    await createAccount('sysadmin', 'SYSTEM_ADMINISTRATOR');
    await createAccount('ceo', 'CEO');
    const hrId = await createAccount('hrm', 'HR_MANAGER');
    const accountsId = await createAccount('accounts', 'ACCOUNTS_OFFICER');
    const opsId = await createAccount('ops', 'OPERATIONS_MANAGER');
    const admin = await login(app, 'sysadmin');
    const hrToken = await login(app, 'hrm');
    await place(admin, hrToken, hrId, 'Hr');
    await place(admin, hrToken, accountsId, 'Accounts');
    await place(admin, hrToken, opsId, 'Operations');

    const ceo = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'ceo')));
    expect(ceo.status).toBe(200);
    expect(ceo.body.data.financeTrend).toHaveLength(6);
    expect(ceo.body.data.budgetUse).toEqual(expect.objectContaining({ budget: expect.any(Number), spent: expect.any(Number) }));
    expect(Array.isArray(ceo.body.data.departmentTasks)).toBe(true);

    const finance = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'accounts')));
    expect(finance.status).toBe(200);
    expect(finance.body.data.financeTrend).toHaveLength(6);
    expect(finance.body.data.financeDetail).toEqual(expect.objectContaining({ receivables: 0, payables: 0, expenseByDepartment: [] }));
    expect(finance.body.data.executive).toBeUndefined();

    const ops = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'ops')));
    expect(ops.status).toBe(200);
    expect(ops.body.data.operationsDetail.trend).toHaveLength(6);
    expect(ops.body.data.operationsDetail).toEqual(expect.objectContaining({ activitiesToday: 0, areas: [], alerts: [] }));

    const hr = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'hrm')));
    expect(hr.status).toBe(200);
    expect(hr.body.data.hrDetail.attendance).toHaveLength(7);
    expect(hr.body.data.hrDetail.hiredThisYear).toBeGreaterThanOrEqual(0);
  });

  it('gives the legal and production managers their matters, harvests against targets and recent work', async () => {
    await createAccount('sysadmin', 'SYSTEM_ADMINISTRATOR');
    const hrId = await createAccount('hrm', 'HR_MANAGER');
    const legalId = await createAccount('legal', 'LEGAL_AFFAIRS');
    const opsId = await createAccount('ops', 'OPERATIONS_MANAGER');
    const admin = await login(app, 'sysadmin');
    const hrToken = await login(app, 'hrm');
    await place(admin, hrToken, hrId, 'Hr');
    await place(admin, hrToken, legalId, 'Legal');
    await place(admin, hrToken, opsId, 'Operations');

    const company = Number((await queryOne<RowDataPacket>(pool, 'SELECT id FROM companies ORDER BY id LIMIT 1'))!.id);
    const department = Number((await queryOne<RowDataPacket>(pool, 'SELECT id FROM departments ORDER BY id LIMIT 1'))!.id);
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 7)}-01`;
    const inTen = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const document = await execute(
      pool,
      `INSERT INTO legal_documents (company_id, reference_number, document_type, title, counterparty, department_id, expiry_on, status, summary, created_by)
       VALUES (?, 'LD-T1', 'contract', 'Land lease', 'Landowner', ?, ?, 'executed', 'Lease', ?)`,
      [company, department, inTen, legalId],
    );
    await execute(pool, `INSERT INTO legal_obligations (document_id, description, due_on) VALUES (?, 'Pay rent', ?)`, [document.insertId, today]);
    await execute(pool, `INSERT INTO legal_risks (company_id, reference_number, title, description, likelihood, impact, created_by) VALUES (?, 'LR-T1', 'Boundary', 'Dispute', 'high', 'medium', ?)`, [company, legalId]);

    const legal = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'legal')));
    expect(legal.status).toBe(200);
    expect(legal.body.data.legalDetail).toEqual(expect.objectContaining({ active: 1, openRisks: 1, highRisks: 1 }));
    expect(legal.body.data.legalDetail.trend).toHaveLength(6);
    expect(legal.body.data.legalDetail.matters[0]).toEqual(expect.objectContaining({ title: 'Land lease', type: 'contract', dueOn: inTen }));
    expect(legal.body.data.legalDetail.obligations[0]).toEqual(expect.objectContaining({ description: 'Pay rent', status: 'open' }));
    expect(legal.body.data.productionDetail).toBeUndefined();

    const farm = await execute(pool, `INSERT INTO farms (company_id, code, name, location, created_by) VALUES (?, 'F1', 'North Farm', 'North', ?)`, [company, opsId]);
    await execute(pool, `INSERT INTO farm_harvests (company_id, reference_number, farm_id, crop, season, harvest_date, quantity_kg, recorded_by) VALUES (?, 'H-T1', ?, 'Maize', '2026A', ?, 2500, ?)`, [company, farm.insertId, today, opsId]);
    await execute(pool, `INSERT INTO farm_production_targets (company_id, farm_id, crop, season, period_start, period_end, target_kg, created_by) VALUES (?, ?, 'Maize', '2026A', ?, ?, 3100, ?)`,
      [company, farm.insertId, monthStart, new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10), opsId]);
    await execute(pool, `INSERT INTO haulage_trips (company_id, reference_number, trip_date, origin, destination, cargo, quantity_kg, status, created_by) VALUES (?, 'T-T1', ?, 'North Farm', 'Depot', 'Maize', 2000, 'in_transit', ?)`, [company, today, opsId]);

    const ops = await request(app).get('/api/v1/dashboard/summary').set(auth(await login(app, 'ops')));
    expect(ops.status).toBe(200);
    const production = ops.body.data.productionDetail;
    expect(production.trend).toHaveLength(6);
    expect(production.trend[5]).toEqual(expect.objectContaining({ outputKg: 2500, targetKg: 3100 }));
    expect(production.farms).toEqual([{ farm: 'North Farm', kg: 2500 }]);
    expect(production.crops[0]).toEqual(expect.objectContaining({ crop: 'Maize', thisMonthKg: 2500 }));
    expect(production.trips).toEqual(expect.objectContaining({ thisMonth: 1, inTransit: 1 }));
    expect(production.recent.map((row: { activity: string }) => row.activity)).toEqual(expect.arrayContaining(['Harvest · Maize (North Farm)', 'Transport · Maize to Depot']));
    expect(ops.body.data.legalDetail).toBeUndefined();
  });
});
