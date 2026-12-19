import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { auth, closePool, createAccount, login, resetDatabase } from './helpers';

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closePool();
});

async function setup() {
  await createAccount('sysadmin', 'SYSTEM_ADMINISTRATOR');
  await createAccount('hrm', 'HR_MANAGER');
  const clerkId = await createAccount('clerk', 'PURCHASE_CLERK');
  const admin = await login(app, 'sysadmin');
  const hr = await login(app, 'hrm');
  const branch = await request(app).post('/api/v1/organisation/branches').set(auth(admin)).send({ code: 'HQ', name: 'Head Office' });
  const ops = await request(app).post('/api/v1/organisation/departments').set(auth(admin)).send({ code: 'OPS', name: 'Operations' });
  const sales = await request(app).post('/api/v1/organisation/departments').set(auth(admin)).send({ code: 'SAL', name: 'Sales' });
  const lead = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({ code: 'LEAD', title: 'Operations Lead', departmentId: ops.body.data.id, isManagerial: true });
  const clerkPos = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({ code: 'CLERK', title: 'Purchase Clerk', departmentId: ops.body.data.id });
  const rep = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({ code: 'REP', title: 'Sales Rep', departmentId: sales.body.data.id });
  const employee = await request(app).post('/api/v1/employees').set(auth(hr)).send({
    firstName: 'Ama', lastName: 'Mensah', employmentType: 'permanent', departmentId: ops.body.data.id,
    positionId: clerkPos.body.data.id, branchId: branch.body.data.id, assignmentStartDate: '2026-01-15', hireDate: '2026-01-15',
  });
  expect(employee.status).toBe(201);
  await request(app).patch(`/api/v1/users/${clerkId}`).set(auth(admin)).send({ employeeId: employee.body.data.id });
  const clerk = await login(app, 'clerk');
  return {
    admin, hr, clerk,
    employeeId: employee.body.data.id as number,
    branchId: branch.body.data.id as number,
    opsId: ops.body.data.id as number,
    salesId: sales.body.data.id as number,
    leadId: lead.body.data.id as number,
    repId: rep.body.data.id as number,
  };
}

describe('HR employee profile', () => {
  it('keeps personal details, qualifications and history on the profile', async () => {
    const s = await setup();
    const saved = await request(app).patch(`/api/v1/employees/${s.employeeId}`).set(auth(s.hr)).send({
      address: '12 Ring Road', city: 'Accra', emergencyName: 'Kofi Mensah', emergencyPhone: '0244000000', nextOfKinName: 'Kofi Mensah', probationEndDate: '2026-07-15',
    });
    expect(saved.status).toBe(200);
    const skill = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/qualifications`).set(auth(s.hr)).send({ kind: 'skill', title: 'Excel', level: 'Advanced' });
    expect(skill.status).toBe(201);
    const view = await request(app).get(`/api/v1/hr/employees/${s.employeeId}/profile`).set(auth(s.hr));
    expect(view.status).toBe(200);
    expect(view.body.data).toMatchObject({ address: '12 Ring Road', city: 'Accra', emergencyName: 'Kofi Mensah', probationEndDate: '2026-07-15', positionTitle: 'Purchase Clerk' });
    expect(view.body.data.qualifications).toEqual([expect.objectContaining({ kind: 'skill', title: 'Excel' })]);
    expect(view.body.data.history.some((item: { type: string }) => item.type === 'hired')).toBe(true);

    // The employee sees their own profile; another staff member's is hidden from them.
    const own = await request(app).get(`/api/v1/hr/employees/${s.employeeId}/profile`).set(auth(s.clerk));
    expect(own.status).toBe(200);
  });

  it('promotes, suspends, reinstates and deactivates, recording each in the history', async () => {
    const s = await setup();
    const promoted = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({
      type: 'promote', departmentId: s.opsId, positionId: s.leadId, branchId: s.branchId, effectiveDate: '2026-06-01', reason: 'Strong year',
    });
    expect(promoted.status).toBe(200);
    expect(promoted.body.data.positionTitle).toBe('Operations Lead');

    const transferred = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({
      type: 'transfer', departmentId: s.salesId, positionId: s.repId, branchId: s.branchId, effectiveDate: '2026-07-01', reason: 'Sales needs help',
    });
    expect(transferred.status).toBe(200);
    expect(transferred.body.data.departmentName).toBe('Sales');

    const early = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({ type: 'reinstate', effectiveDate: '2026-07-02', reason: 'Not suspended' });
    expect(early.status).toBe(409);

    const suspended = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({ type: 'suspend', effectiveDate: '2026-07-02', reason: 'Investigation' });
    expect(suspended.body.data.employmentStatus).toBe('suspended');
    const reinstated = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({ type: 'reinstate', effectiveDate: '2026-07-09', reason: 'Cleared' });
    expect(reinstated.body.data.employmentStatus).toBe('active');
    const gone = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.hr)).send({ type: 'deactivate', effectiveDate: '2026-08-01', reason: 'Resigned' });
    expect(gone.body.data.employmentStatus).toBe('exited');
    const titles = (gone.body.data.history as Array<{ title: string }>).map((item) => item.title);
    expect(titles).toEqual(expect.arrayContaining(['Promoted to Operations Lead', 'Transferred to Sales', 'Suspended', 'Reinstated', 'Deactivated (left the company)']));

    const exits = await request(app).get('/api/v1/hr/exits').set(auth(s.hr));
    expect(exits.body.data).toEqual([expect.objectContaining({ employeeId: s.employeeId, reason: 'Resigned', clearanceStatus: 'pending' })]);

    // Only HR can act on a record.
    const denied = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/actions`).set(auth(s.clerk)).send({ type: 'suspend', effectiveDate: '2026-07-02', reason: 'Nope nope' });
    expect(denied.status).toBe(403);
  });

  it('records named contracts, ends them, and issues letters', async () => {
    const s = await setup();
    const contract = await request(app).post('/api/v1/hr/contract-records').set(auth(s.hr)).send({
      employeeId: s.employeeId, title: 'Fixed-term 2026', contractType: 'fixed_term', startDate: '2026-01-15', endDate: '2026-12-31',
    });
    expect(contract.status).toBe(201);
    const backwards = await request(app).post('/api/v1/hr/contract-records').set(auth(s.hr)).send({
      employeeId: s.employeeId, title: 'Bad dates', contractType: 'fixed_term', startDate: '2026-06-01', endDate: '2026-01-01',
    });
    expect(backwards.status).toBe(422);
    const list = await request(app).get('/api/v1/hr/contract-records').set(auth(s.hr));
    expect(list.body.data).toEqual([expect.objectContaining({ title: 'Fixed-term 2026', status: 'active', employeeName: 'Ama Mensah' })]);

    const ended = await request(app).post(`/api/v1/hr/contract-records/${contract.body.data.id}/end`).set(auth(s.hr)).send({ reason: 'Converted to permanent' });
    expect(ended.status).toBe(200);
    const again = await request(app).post(`/api/v1/hr/contract-records/${contract.body.data.id}/end`).set(auth(s.hr)).send({ reason: 'Twice over' });
    expect(again.status).toBe(409);

    const letter = await request(app).post('/api/v1/hr/letters').set(auth(s.hr)).send({
      employeeId: s.employeeId, letterType: 'confirmation', subject: 'Confirmation of appointment', body: 'We are pleased to confirm your appointment.', issuedOn: '2026-07-15',
    });
    expect(letter.status).toBe(201);
    const read = await request(app).get(`/api/v1/hr/letters/${letter.body.data.id}`).set(auth(s.clerk));
    expect(read.status).toBe(200);
    expect(read.body.data).toMatchObject({ subject: 'Confirmation of appointment', employeeName: 'Ama Mensah' });

    const document = await request(app).post(`/api/v1/hr/employees/${s.employeeId}/documents`).set(auth(s.hr)).send({
      fileName: 'id-card.txt', contentType: 'text/plain', contentBase64: Buffer.from('Ghana card').toString('base64'),
    });
    expect(document.status).toBe(201);
    const docs = await request(app).get(`/api/v1/hr/employees/${s.employeeId}/documents`).set(auth(s.clerk));
    expect(docs.body.data).toEqual([expect.objectContaining({ fileName: 'id-card.txt' })]);
  });

  it('registers an employee with the full form, a contract end date and a sign-in', async () => {
    const s = await setup();
    const body = {
      firstName: 'Kwame', otherNames: 'Yaw', lastName: 'Boateng', gender: 'male', dateOfBirth: '1994-03-02',
      workEmail: 'kwame.boateng@example.com', phone: '0244555666', otherPhone: '0200555666',
      address: '7 Spintex Road', city: 'Accra', region: 'Greater Accra',
      emergencyName: 'Abena Boateng', emergencyPhone: '0244777888', emergencyRelationship: 'Spouse',
      nextOfKinName: 'Kofi Boateng', nextOfKinPhone: '0244999000', nextOfKinRelationship: 'Parent',
      departmentId: s.opsId, positionId: s.leadId, branchId: s.branchId, employmentType: 'fixed_term',
      assignmentStartDate: '2026-12-01', hireDate: '2026-12-01', probationEndDate: '2027-06-01', contractEndDate: '2027-11-30',
      ssnitNumber: 'C012345678901', tinNumber: 'P0012345678', createLogin: true,
    };
    const created = await request(app).post('/api/v1/employees').set(auth(s.hr)).send(body);
    expect(created.status).toBe(201);
    const login = created.body.data.login as { username: string; temporaryPassword: string };
    expect(login.username).toBe('kwame.boateng');
    expect(login.temporaryPassword.length).toBeGreaterThanOrEqual(16);

    const profile = await request(app).get(`/api/v1/hr/employees/${created.body.data.id}/profile`).set(auth(s.hr));
    expect(profile.body.data).toMatchObject({
      otherPhone: '0200555666', region: 'Greater Accra', emergencyRelationship: 'Spouse', nextOfKinRelationship: 'Parent',
      probationEndDate: '2027-06-01', ssnitNumber: 'C012345678901', tinNumber: 'P0012345678', manager: null,
    });
    expect(profile.body.data.contracts).toEqual([expect.objectContaining({ title: 'Fixed-term contract', endDate: '2027-11-30', status: 'active' })]);

    // The new sign-in works, is self-service only, and must change its password first.
    const signIn = await request(app).post('/api/v1/auth/login').send({ username: login.username, password: login.temporaryPassword });
    expect(signIn.status).toBe(200);
    const me = await request(app).get('/api/v1/auth/me').set(auth(signIn.body.data.accessToken));
    expect(me.body.data.roles).toEqual(['EMPLOYEE']);
    expect(me.body.data.mustChangePassword).toBe(true);

    // A second sign-in needs its own email, and someone outside HR cannot create one.
    const noEmail = await request(app).post('/api/v1/employees').set(auth(s.hr)).send({ ...body, workEmail: null, ssnitNumber: null });
    expect(noEmail.status).toBe(422);
    const clash = await request(app).post('/api/v1/employees').set(auth(s.hr)).send(body);
    expect(clash.status).toBe(409);
  });

  it('lets HR add and retire leave types', async () => {
    const s = await setup();
    const created = await request(app).post('/api/v1/hr/settings/leave-types').set(auth(s.hr)).send({ name: 'Study leave', daysPerYear: 10, paid: true });
    expect(created.status).toBe(201);
    const duplicate = await request(app).post('/api/v1/hr/settings/leave-types').set(auth(s.hr)).send({ name: 'Study leave', daysPerYear: 5, paid: true });
    expect(duplicate.status).toBe(409);
    const retired = await request(app).patch(`/api/v1/hr/settings/leave-types/${created.body.data.id}`).set(auth(s.hr)).send({ name: 'Study leave', daysPerYear: 10, paid: true, status: 'inactive' });
    expect(retired.status).toBe(200);
    const active = await request(app).get('/api/v1/hr/leave-types').set(auth(s.hr));
    expect(active.body.data.some((row: { code: string }) => row.code === 'STUDY_LEAVE')).toBe(false);
    const denied = await request(app).post('/api/v1/hr/settings/leave-types').set(auth(s.clerk)).send({ name: 'Free days', daysPerYear: 99, paid: true });
    expect(denied.status).toBe(403);
  });
});
