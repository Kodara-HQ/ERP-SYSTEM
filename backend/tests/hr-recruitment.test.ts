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

async function decide(token: string, id: number) {
  const response = await request(app).post(`/api/v1/approvals/requests/${id}/decision`).set(auth(token)).send({ action: 'approve', comment: 'Reviewed.' });
  expect(response.status).toBe(200);
}

async function setup() {
  await createAccount('sysadmin', 'SYSTEM_ADMINISTRATOR');
  await createAccount('officer', 'HR_OFFICER');
  await createAccount('ceo', 'CEO');
  await createAccount('hrm', 'HR_MANAGER');
  await createAccount('clerk', 'PURCHASE_CLERK');
  const admin = await login(app, 'sysadmin');
  const branch = await request(app).post('/api/v1/organisation/branches').set(auth(admin)).send({ code: 'HQ', name: 'Head Office' });
  const ops = await request(app).post('/api/v1/organisation/departments').set(auth(admin)).send({ code: 'OPS', name: 'Operations' });
  const clerkPos = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({ code: 'CLERK', title: 'Yard Clerk', departmentId: ops.body.data.id });
  return {
    admin,
    officer: await login(app, 'officer'),
    hr: await login(app, 'hrm'),
    ceo: await login(app, 'ceo'),
    clerk: await login(app, 'clerk'),
    branchId: branch.body.data.id as number,
    opsId: ops.body.data.id as number,
    positionId: clerkPos.body.data.id as number,
  };
}

describe('HR recruitment pipeline', () => {
  it('runs a requisition through approval, advertising, interview and offer to a new employee', async () => {
    const s = await setup();
    const requisition = await request(app).post('/api/v1/hr/recruitment/requisitions').set(auth(s.officer)).send({
      departmentId: s.opsId, positionId: s.positionId, branchId: s.branchId, headcount: 1, justification: 'The yard counter has no cover on weekends.',
    });
    expect(requisition.status).toBe(201);
    const id = requisition.body.data.id as number;

    // Not approved yet: it cannot be advertised.
    const early = await request(app).post(`/api/v1/hr/recruitment/vacancies/${id}/advertise`).set(auth(s.officer)).send({
      title: 'Yard Clerk', description: 'Runs the yard counter.', requirements: 'SHS certificate',
    });
    expect(early.status).toBe(409);

    await decide(s.hr, requisition.body.data.approvalRequestId);
    await decide(s.ceo, requisition.body.data.approvalRequestId);

    const advertised = await request(app).post(`/api/v1/hr/recruitment/vacancies/${id}/advertise`).set(auth(s.officer)).send({
      title: 'Yard Clerk', description: 'Runs the yard counter on weekdays and weekends.', requirements: 'SHS certificate and two years of retail work',
      salaryMin: 2000, salaryMax: 2600, closingDate: '2099-01-31', advertisingCost: 350, agencyCost: 0,
    });
    expect(advertised.status).toBe(200);
    expect(advertised.body.data).toMatchObject({ status: 'open', justification: 'The yard counter has no cover on weekends.', cost: 350, closingDate: '2099-01-31' });

    const applicant = await request(app).post('/api/v1/hr/recruitment/applicants').set(auth(s.officer)).send({
      vacancyId: id, firstName: 'Esi', lastName: 'Asante', email: 'esi.asante@example.com', phone: '0200000001', source: 'Referral', screeningScore: 72,
    });
    expect(applicant.status).toBe(201);
    expect(applicant.body.data.status).toBe('screened');
    const duplicate = await request(app).post('/api/v1/hr/recruitment/applicants').set(auth(s.officer)).send({
      vacancyId: id, firstName: 'Esi', lastName: 'Asante', email: 'ESI.asante@example.com',
    });
    expect(duplicate.status).toBe(409);
    const applicantId = applicant.body.data.id as number;

    expect((await request(app).post(`/api/v1/hr/recruitment/applicants/${applicantId}/status`).set(auth(s.officer)).send({ status: 'shortlisted' })).status).toBe(200);
    const interview = await request(app).post(`/api/v1/hr/recruitment/applicants/${applicantId}/interviews`).set(auth(s.officer)).send({
      scheduledAt: '2099-01-05T10:00', mode: 'in_person', location: 'Head Office',
    });
    expect(interview.status).toBe(201);
    const result = await request(app).post(`/api/v1/hr/recruitment/interviews/${interview.body.data.id}/result`).set(auth(s.officer)).send({ score: 81, recommendation: 'hire', comments: 'Clear and calm.' });
    expect(result.status).toBe(200);

    const offer = await request(app).post(`/api/v1/hr/recruitment/applicants/${applicantId}/offers`).set(auth(s.officer)).send({
      basicSalary: 2400, startDate: '2099-02-01', expiresOn: '2099-01-20', employmentType: 'permanent',
    });
    expect(offer.status).toBe(201);
    const second = await request(app).post(`/api/v1/hr/recruitment/applicants/${applicantId}/offers`).set(auth(s.officer)).send({ basicSalary: 2500, startDate: '2099-02-01' });
    expect(second.status).toBe(409);

    const accepted = await request(app).post(`/api/v1/hr/recruitment/offers/${offer.body.data.id}/decision`).set(auth(s.officer)).send({ decision: 'accepted', createLogin: true });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.employeeNumber).toBeTruthy();
    expect(accepted.body.data.login.username).toBe('esi.asante');

    const list = await request(app).get('/api/v1/hr/recruitment/applicants').set(auth(s.officer));
    const row = list.body.data.find((item: { id: number }) => item.id === applicantId);
    expect(row).toMatchObject({ status: 'hired', source: 'Referral', screeningScore: 72 });
    expect(row.interviews[0]).toMatchObject({ score: 81, recommendation: 'hire' });
    expect(row.offers[0].status).toBe('accepted');

    const vacancies = await request(app).get('/api/v1/hr/recruitment').set(auth(s.officer));
    expect(vacancies.body.data[0]).toMatchObject({ status: 'filled', filled: 1, applicants: 1 });
    const metrics = await request(app).get('/api/v1/hr/recruitment/metrics').set(auth(s.officer));
    expect(metrics.body.data[0]).toMatchObject({ applicants: 1, filled: 1, cost: 350, costPerHire: 350 });

    const employee = await request(app).get(`/api/v1/employees/${accepted.body.data.employeeId}`).set(auth(s.hr));
    expect(employee.body.data).toMatchObject({ firstName: 'Esi', employmentStatus: 'probation' });

    // A filled vacancy takes no more applicants, and people outside HR cannot see the pipeline.
    const late = await request(app).post('/api/v1/hr/recruitment/applicants').set(auth(s.officer)).send({ vacancyId: id, firstName: 'Late', lastName: 'Comer' });
    expect(late.status).toBe(409);
    expect((await request(app).get('/api/v1/hr/recruitment/applicants').set(auth(s.clerk))).status).toBe(403);
  });

  it('builds HR reports with department and date filters and exports them', async () => {
    const s = await setup();
    const hired = await request(app).post('/api/v1/employees').set(auth(s.hr)).send({
      firstName: 'Kojo', lastName: 'Antwi', employmentType: 'permanent', departmentId: s.opsId, positionId: s.positionId,
      branchId: s.branchId, assignmentStartDate: '2026-01-15', hireDate: '2026-01-15',
    });
    expect(hired.status).toBe(201);

    const catalog = await request(app).get('/api/v1/hr/analytics').set(auth(s.hr));
    expect(catalog.status).toBe(200);
    const names = catalog.body.data.map((item: { name: string }) => item.name);
    expect(names).toEqual(expect.arrayContaining(['employees', 'headcount', 'turnover', 'leave', 'recruitment', 'contracts']));

    const master = await request(app).get(`/api/v1/hr/analytics/employees?departmentId=${s.opsId}`).set(auth(s.hr));
    expect(master.status).toBe(200);
    expect(master.body.data.rows).toEqual([expect.objectContaining({ name: 'Kojo Antwi', department: 'Operations', jobTitle: 'Yard Clerk' })]);
    const headcount = await request(app).get('/api/v1/hr/analytics/headcount').set(auth(s.hr));
    expect(headcount.body.data.rows[0]).toMatchObject({ department: 'Operations', total: 1 });

    for (const name of names) {
      const response = await request(app).get(`/api/v1/hr/analytics/${name}?from=2026-01-01&to=2026-12-31`).set(auth(s.hr));
      expect(response.status, name).toBe(200);
    }
    const backwards = await request(app).get('/api/v1/hr/analytics/turnover?from=2026-12-01&to=2026-01-01').set(auth(s.hr));
    expect(backwards.status).toBe(422);

    const xlsx = await request(app).get('/api/v1/hr/analytics/headcount?format=xlsx').set(auth(s.hr));
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    const pdf = await request(app).get('/api/v1/hr/analytics/employees?format=pdf').set(auth(s.hr));
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('pdf');

    expect((await request(app).get('/api/v1/hr/analytics/employees').set(auth(s.clerk))).status).toBe(403);
  });

  it('filters leave by status and date window and shows the employee number', async () => {
    const s = await setup();
    const hired = await request(app).post('/api/v1/employees').set(auth(s.hr)).send({
      firstName: 'Kojo', lastName: 'Antwi', employmentType: 'permanent', departmentId: s.opsId, positionId: s.positionId,
      branchId: s.branchId, assignmentStartDate: '2026-01-15', hireDate: '2026-01-15',
    });
    const types = await request(app).get('/api/v1/hr/leave-types').set(auth(s.hr));
    const annual = types.body.data.find((type: { paid: boolean }) => type.paid) ?? types.body.data[0];
    const leave = await request(app).post('/api/v1/hr/leave').set(auth(s.hr)).send({
      employeeId: hired.body.data.id, leaveTypeCode: annual.code, startDate: '2026-12-21', endDate: '2026-12-23', reason: 'Family visit upcountry',
    });
    expect(leave.status).toBe(201);
    const pending = await request(app).get('/api/v1/hr/leave?status=pending').set(auth(s.hr));
    expect(pending.body.data).toEqual([expect.objectContaining({ employeeNumber: hired.body.data.employeeNumber, employeeName: 'Kojo Antwi' })]);
    const approved = await request(app).get('/api/v1/hr/leave?status=approved').set(auth(s.hr));
    expect(approved.body.data).toEqual([]);
    const outside = await request(app).get('/api/v1/hr/leave?from=2027-01-01&to=2027-01-31').set(auth(s.hr));
    expect(outside.body.data).toEqual([]);
  });
});
