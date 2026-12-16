import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/database/pool';
import { auth, closePool, createAccount, login, resetDatabase } from './helpers';

const app = createApp();


beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closePool();
});

async function tokens() {
  await createAccount('sysadmin', 'SYSTEM_ADMINISTRATOR');
  await createAccount('hrm', 'HR_MANAGER');
  const opsId = await createAccount('ops', 'OPERATIONS_MANAGER');
  const accountsId = await createAccount('accounts', 'ACCOUNTS_OFFICER');
  await createAccount('accounts2', 'ACCOUNTS_OFFICER');
  await createAccount('ceo', 'CEO');
  await createAccount('it', 'IT_MARKETING_MANAGER');
  const clerkId = await createAccount('clerk', 'PURCHASE_CLERK');
  return {
    opsId,
    accountsId,
    clerkId,
    admin: await login(app, 'sysadmin'),
    hr: await login(app, 'hrm'),
    ops: await login(app, 'ops'),
    accounts: await login(app, 'accounts'),
    ceo: await login(app, 'ceo'),
    it: await login(app, 'it'),
    clerk: await login(app, 'clerk'),
  };
}

async function structure(admin: string) {
  const branch = await request(app).post('/api/v1/organisation/branches').set(auth(admin)).send({ code: 'HQ', name: 'Head Office' });
  const department = await request(app).post('/api/v1/organisation/departments').set(auth(admin)).send({ code: 'OPS', name: 'Operations' });
  const lead = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({
    code: 'LEAD', title: 'Operations Lead', departmentId: department.body.data.id, isManagerial: true,
  });
  const clerk = await request(app).post('/api/v1/organisation/positions').set(auth(admin)).send({
    code: 'CLERK', title: 'Purchase Clerk', departmentId: department.body.data.id,
  });
  return {
    branchId: branch.body.data.id as number,
    departmentId: department.body.data.id as number,
    leadPositionId: lead.body.data.id as number,
    clerkPositionId: clerk.body.data.id as number,
  };
}

async function hire(hr: string, admin: string, userId: number, input: {
  firstName: string;
  lastName: string;
  departmentId: number;
  positionId: number;
  branchId: number;
}) {
  const employee = await request(app).post('/api/v1/employees').set(auth(hr)).send({
    firstName: input.firstName,
    lastName: input.lastName,
    employmentType: 'permanent',
    departmentId: input.departmentId,
    positionId: input.positionId,
    branchId: input.branchId,
    assignmentStartDate: '2026-01-15',
  });
  expect(employee.status).toBe(201);
  const linked = await request(app).patch(`/api/v1/users/${userId}`).set(auth(admin)).send({ employeeId: employee.body.data.id });
  expect(linked.status).toBe(200);
}

async function decide(token: string, id: number) {
  const response = await request(app).post(`/api/v1/approvals/requests/${id}/decision`).set(auth(token)).send({ action: 'approve', comment: 'Reviewed.' });
  expect(response.status).toBe(200);
  return response.body.data.status as string;
}

function byCode<T extends { code: string }>(rows: T[], code: string): T {
  const found = rows.find((row) => row.code === code);
  if (!found) throw new Error(`Missing ${code}`);
  return found;
}

async function setup() {
  const session = await tokens();
  const org = await structure(session.admin);
  await hire(session.hr, session.admin, session.opsId, { firstName: 'Test', lastName: 'Lead', ...org, positionId: org.leadPositionId });
  await hire(session.hr, session.admin, session.clerkId, { firstName: 'Test', lastName: 'Clerk', ...org, positionId: org.clerkPositionId });
  await hire(session.hr, session.admin, session.accountsId, { firstName: 'Test', lastName: 'Accounts', ...org, positionId: org.clerkPositionId });
  const accounts = (await request(app).get('/api/v1/finance/accounts').set(auth(session.accounts))).body.data as Array<{ id: number; code: string }>;
  const cash = (await request(app).get('/api/v1/finance/cash').set(auth(session.accounts))).body.data as Array<{ id: number; code: string }>;
  return { session, org, accounts, bankId: byCode(cash, 'BANK').id, cashId: byCode(cash, 'CASH').id };
}

async function report(token: string) {
  const response = await request(app).get('/api/v1/finance/reports?from=2026-01-01&to=2026-12-31').set(auth(token));
  expect(response.status).toBe(200);
  const trial = response.body.data.trialBalance as Array<{ code: string; debit: number; credit: number }>;
  expect(trial.reduce((sum, row) => sum + Math.round(row.debit * 100), 0)).toBe(trial.reduce((sum, row) => sum + Math.round(row.credit * 100), 0));
  return { data: response.body.data, balance: (code: string) => { const row = trial.find((line) => line.code === code); return row ? Math.round((row.debit - row.credit) * 100) / 100 : 0; } };
}

describe('finance records', () => {
  it('records income with tax, confirms it with a receipt, refunds part and reverses only without refunds', async () => {
    const { session, accounts, bankId, org } = await setup();
    const draft = await request(app).post('/api/v1/finance/income').set(auth(session.accounts)).send({
      revenueDate: '2026-11-10', revenueSource: 'services', payerName: 'Harbour Traders', description: 'Haulage services in November',
      departmentId: org.departmentId, paymentMethod: 'bank_transfer', cashAccountId: bankId, amount: 115, taxAmount: 15, transactionReference: 'TRX-501',
    });
    expect(draft.status).toBe(201);
    expect(draft.body.data).toEqual(expect.objectContaining({ status: 'draft', netAmount: 100, receiptNumber: null, incomeAccount: '4100 · Service income' }));
    expect((await report(session.accounts)).balance('4100')).toBe(0);

    const confirmed = await request(app).post(`/api/v1/finance/income/${draft.body.data.id}/confirm`).set(auth(session.accounts));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('confirmed');
    expect(confirmed.body.data.receiptNumber).toMatch(/-RCT-\d{5}$/);
    let books = await report(session.accounts);
    expect(books.balance('1010')).toBe(115);
    expect(books.balance('4100')).toBe(-100);
    expect(books.balance('2100')).toBe(-15);

    const lines = await request(app).get(`/api/v1/finance/cash/${bankId}/lines?to=2026-12-31`).set(auth(session.accounts));
    expect(lines.body.data).toEqual([expect.objectContaining({ debit: 115, transactionReference: 'TRX-501' })]);

    const tooMuch = await request(app).post(`/api/v1/finance/income/${draft.body.data.id}/refunds`).set(auth(session.accounts)).send({
      amount: 200, refundDate: '2026-11-12', paymentMethod: 'bank_transfer', reason: 'Customer overpaid us',
    });
    expect(tooMuch.status).toBe(422);
    const refund = await request(app).post(`/api/v1/finance/income/${draft.body.data.id}/refunds`).set(auth(session.accounts)).send({
      amount: 23, refundDate: '2026-11-12', paymentMethod: 'bank_transfer', reason: 'One trip was cancelled',
    });
    expect(refund.status).toBe(201);
    expect(refund.body.data.refundedAmount).toBe(23);
    expect(refund.body.data.refunds).toHaveLength(1);
    books = await report(session.accounts);
    expect(books.balance('1010')).toBe(92);
    expect(books.balance('4100')).toBe(-80);
    expect(books.balance('2100')).toBe(-12);

    const blocked = await request(app).post(`/api/v1/finance/income/${draft.body.data.id}/reverse`).set(auth(session.accounts)).send({ reason: 'Recorded twice by mistake' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('HAS_REFUNDS');

    const other = await request(app).post('/api/v1/finance/income').set(auth(session.accounts)).send({
      revenueDate: '2026-11-11', revenueSource: 'other', payerName: 'Scrap buyer', description: 'Sale of scrap metal',
      paymentMethod: 'cash', cashAccountId: bankId, amount: 40, confirm: true,
    });
    expect(other.body.data.status).toBe('confirmed');
    const reversed = await request(app).post(`/api/v1/finance/income/${other.body.data.id}/reverse`).set(auth(session.accounts)).send({ reason: 'Recorded twice by mistake' });
    expect(reversed.status).toBe(200);
    expect(reversed.body.data.status).toBe('reversed');
    expect((await report(session.accounts)).balance('4900')).toBe(0);

    const clerk = await request(app).post('/api/v1/finance/income').set(auth(session.clerk)).send({
      revenueDate: '2026-11-11', revenueSource: 'other', payerName: 'Scrap buyer', description: 'Not allowed for a clerk',
      paymentMethod: 'cash', cashAccountId: bankId, amount: 40,
    });
    expect(clerk.status).toBe(403);
    expect(byCode(accounts, '1200')).toBeTruthy();
  });

  it('settles a customer invoice from an income record and reopens it on reversal', async () => {
    const { session, bankId } = await setup();
    const customer = await request(app).post('/api/v1/finance/customers').set(auth(session.accounts)).send({ name: 'Yard Buyer' });
    const bill = await request(app).post('/api/v1/finance/customer-invoices').set(auth(session.accounts)).send({
      customerId: customer.body.data.id, invoiceDate: '2026-11-11', description: 'November yard services.', amount: 100,
    });
    const taxed = await request(app).post('/api/v1/finance/income').set(auth(session.accounts)).send({
      revenueDate: '2026-11-15', revenueSource: 'sales', customerInvoiceId: bill.body.data.id, description: 'Part payment on invoice',
      paymentMethod: 'mobile_money', cashAccountId: bankId, amount: 40, taxAmount: 4,
    });
    expect(taxed.status).toBe(422);
    const part = await request(app).post('/api/v1/finance/income').set(auth(session.accounts)).send({
      revenueDate: '2026-11-15', revenueSource: 'sales', customerInvoiceId: bill.body.data.id, description: 'Part payment on invoice',
      paymentMethod: 'mobile_money', cashAccountId: bankId, amount: 40, confirm: true,
    });
    expect(part.status).toBe(201);
    expect(part.body.data).toEqual(expect.objectContaining({ payerName: 'Yard Buyer', status: 'confirmed' }));
    let invoices = (await request(app).get('/api/v1/finance/customer-invoices').set(auth(session.accounts))).body.data;
    expect(invoices[0].outstanding).toBe(60);
    const reversed = await request(app).post(`/api/v1/finance/income/${part.body.data.id}/reverse`).set(auth(session.accounts)).send({ reason: 'Payment bounced at the bank' });
    expect(reversed.status).toBe(200);
    invoices = (await request(app).get('/api/v1/finance/customer-invoices').set(auth(session.accounts))).body.data;
    expect(invoices[0]).toEqual(expect.objectContaining({ outstanding: 100, status: 'open' }));
    const books = await report(session.accounts);
    expect(books.balance('1100')).toBe(100);
  });

  it('keeps expense approval and payment apart, pays in parts and stops spending beyond the budget', async () => {
    const { session, org, accounts, bankId } = await setup();
    const transport = byCode(accounts, '5200').id;
    const budget = await request(app).post('/api/v1/finance/budgets').set(auth(session.ops)).send({
      departmentId: org.departmentId, ledgerAccountId: transport, budgetYear: 2026, amount: 100,
      name: 'Transport 2026', category: 'operational', purpose: 'Transport for the operations team.', submit: false,
    });
    expect(budget.status).toBe(201);
    expect(budget.body.data).toEqual(expect.objectContaining({ status: 'draft', approvalRequestId: null, name: 'Transport 2026' }));
    const duplicate = await request(app).post('/api/v1/finance/budgets').set(auth(session.ops)).send({
      departmentId: org.departmentId, ledgerAccountId: transport, budgetYear: 2026, amount: 50, purpose: 'A second transport budget.',
    });
    expect(duplicate.status).toBe(409);
    const submitted = await request(app).post(`/api/v1/finance/budgets/${budget.body.data.id}/submit`).set(auth(session.ops));
    expect(submitted.body.data.status).toBe('submitted');
    await decide(session.accounts, submitted.body.data.approvalRequestId);
    expect(await decide(session.ceo, submitted.body.data.approvalRequestId)).toBe('approved');

    const expense = await request(app).post('/api/v1/finance/payments').set(auth(session.clerk)).send({
      payee: 'City Taxis', purpose: 'Staff transport to the farm sites', amount: 80, taxAmount: 8, expenseAccountId: transport,
      cashAccountId: bankId, expenseDate: '2026-11-20', paymentMethod: 'mobile_money', documentNumber: 'CT-77',
    });
    expect(expense.status).toBe(201);
    expect(expense.body.data).toEqual(expect.objectContaining({ budgetId: budget.body.data.id, approvalStatus: 'pending', paymentStatus: 'unpaid', category: 'Transport' }));
    const over = await request(app).post('/api/v1/finance/payments').set(auth(session.clerk)).send({
      payee: 'City Taxis', purpose: 'More staff transport', amount: 30, expenseAccountId: transport, cashAccountId: bankId, expenseDate: '2026-11-21',
    });
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe('OVER_BUDGET');

    await decide(session.ops, expense.body.data.approvalRequestId);
    expect(await decide(session.accounts, expense.body.data.approvalRequestId)).toBe('approved');
    const list = (await request(app).get('/api/v1/finance/payments').set(auth(session.ops))).body.data;
    let budgets = (await request(app).get('/api/v1/finance/budgets').set(auth(session.ops))).body.data;
    expect(budgets[0]).toEqual(expect.objectContaining({ allocation: 100, spent: 0, committed: 80, available: 20 }));

    const part = await request(app).post(`/api/v1/finance/payments/${expense.body.data.id}/pay`).set(auth(session.accounts)).send({ amount: 50, transactionReference: 'MM-1' });
    expect(part.status).toBe(200);
    expect(part.body.data).toEqual(expect.objectContaining({ status: 'approved', paymentStatus: 'partially_paid', amountPaid: 50, outstanding: 30 }));
    const tooMuch = await request(app).post(`/api/v1/finance/payments/${expense.body.data.id}/pay`).set(auth(session.accounts)).send({ amount: 40 });
    expect(tooMuch.status).toBe(422);
    const rest = await request(app).post(`/api/v1/finance/payments/${expense.body.data.id}/pay`).set(auth(session.accounts)).send({});
    expect(rest.body.data).toEqual(expect.objectContaining({ status: 'paid', paymentStatus: 'paid', outstanding: 0 }));
    const history = await request(app).get(`/api/v1/finance/payments/${expense.body.data.id}/history`).set(auth(session.accounts));
    expect(history.body.data.map((row: { amount: number }) => row.amount)).toEqual([50, 30]);
    const books = await report(session.accounts);
    expect(books.balance('5200')).toBe(72);
    expect(books.balance('1200')).toBe(8);

    budgets = (await request(app).get('/api/v1/finance/budgets').set(auth(session.ops))).body.data;
    expect(budgets[0]).toEqual(expect.objectContaining({ spent: 72, committed: 0, available: 28 }));
    const low = await request(app).post(`/api/v1/finance/budgets/${budget.body.data.id}/revise`).set(auth(session.accounts)).send({ revisedAmount: 50, reason: 'Cut after the review' });
    expect(low.status).toBe(422);
    const revised = await request(app).post(`/api/v1/finance/budgets/${budget.body.data.id}/revise`).set(auth(session.accounts)).send({ revisedAmount: 150, reason: 'More farm visits planned' });
    expect(revised.body.data).toEqual(expect.objectContaining({ revisedAmount: 150, available: 78 }));
    const closed = await request(app).post(`/api/v1/finance/budgets/${budget.body.data.id}/close`).set(auth(session.accounts));
    expect(closed.body.data.status).toBe('closed');
    const afterClose = await request(app).post('/api/v1/finance/payments').set(auth(session.clerk)).send({
      payee: 'City Taxis', purpose: 'Transport after closing', amount: 10, expenseAccountId: transport, cashAccountId: bankId, expenseDate: '2026-11-25',
    });
    expect(afterClose.status).toBe(422);
    expect(afterClose.body.error.code).toBe('BUDGET_CLOSED');

    const attached = await request(app).post(`/api/v1/finance/expenses/${expense.body.data.id}/documents`).set(auth(session.clerk)).send({
      fileName: 'receipt.txt', contentType: 'text/plain', contentBase64: Buffer.from('Taxi receipt').toString('base64'),
    });
    expect(attached.status).toBe(201);
    const files = await request(app).get(`/api/v1/finance/expenses/${expense.body.data.id}/documents`).set(auth(session.accounts));
    expect(files.body.data).toHaveLength(1);
  });
});
