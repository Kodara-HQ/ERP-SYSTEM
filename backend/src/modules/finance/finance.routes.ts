import { Router, type Request } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate';
import { requireWorkspace } from '../../services/workspaces';
import { asyncRoute } from '../../middleware/asyncHandler';
import { validate } from '../../middleware/validate';
import { requestMeta } from '../../services/auditService';
import { sendReport } from '../../services/reportFiles';
import { todayIso } from '../../utils/pagination';
import { pool } from '../../database/pool';
import { query, queryOne, withTransaction } from '../../database/query';
import type { RowDataPacket } from '../../database/rows';
import { documentContent, listDocuments, storeDocument } from '../../services/documents';
import { writeAudit } from '../../services/auditService';
import { requireCompanyId } from '../../services/companyContext';
import { hasPermission } from '../../services/access';
import { HttpError, notFound } from '../../utils/httpError';
import type { AuthContext } from '../../types/auth';
import { confirmIncome, createIncome, getIncome, listIncome, refundIncome, reverseIncome } from './finance.income';
import {
  createAccount,
  closeBudget,
  createBudget,
  createCashAccount,
  createCustomer,
  createCustomerInvoice,
  createJournal,
  createPayment,
  financeReportTables,
  financeSummary,
  financeSummaryToCsv,
  listAccounts,
  listBudgets,
  listCashAccounts,
  listCustomerInvoices,
  listCustomers,
  listJournals,
  listPayments,
  payRequest,
  paymentHistory,
  postPettyExpense,
  postSupplierInvoice,
  receiveCustomerPayment,
  reconcile,
  resubmitPayment,
  reviseBudget,
  submitBudget,
  reverseJournal,
  setAccountStatus,
  unclearedLines,
} from './finance.service';
import {
  accountStatusSchema,
  accountWriteSchema,
  budgetReviseSchema,
  documentBody,
  documentEntities,
  documentFileParams,
  documentParams,
  incomeRefundSchema,
  incomeReverseSchema,
  incomeWriteSchema,
  payExpenseSchema,
  budgetWriteSchema,
  cashWriteSchema,
  customerInvoiceSchema,
  customerWriteSchema,
  idParamSchema,
  journalWriteSchema,
  paymentWriteSchema,
  pettySchema,
  receiptSchema,
  reconcileSchema,
  reportQuerySchema,
  reverseSchema,
  supplierPostSchema,
} from './finance.schema';

function actor(req: Request) {
  return { userId: req.auth!.userId, ...requestMeta(req) };
}

function reportRange(query: { from?: string; to?: string; year?: number; quarter?: number; financialYear?: number }) {
  const pad = (value: number) => String(value).padStart(2, '0');
  if (query.financialYear) {
    return { from: `${query.financialYear}-01-01`, to: `${query.financialYear}-12-31` };
  }
  if (query.year && query.quarter) {
    const startMonth = (query.quarter - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const endDay = new Date(Date.UTC(query.year, endMonth, 0)).getUTCDate();
    return { from: `${query.year}-${pad(startMonth)}-01`, to: `${query.year}-${pad(endMonth)}-${pad(endDay)}` };
  }
  if (query.year) return { from: `${query.year}-01-01`, to: `${query.year}-12-31` };
  const today = todayIso();
  return { from: query.from ?? `${today.slice(0, 4)}-01-01`, to: query.to ?? today };
}

export const financeRouter = Router();
financeRouter.use(requireAuth);
const books = requireWorkspace('finance');

financeRouter.get('/accounts', requirePermission('finance.view', 'finance.manage', 'finance.request'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listAccounts() });
}));

financeRouter.post('/accounts', requirePermission('finance.manage'), books, validate({ body: accountWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createAccount(req.body) });
}));

financeRouter.patch('/accounts/:id', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: accountStatusSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await setAccountStatus(Number(req.params.id), req.body.status) });
}));

financeRouter.get('/cash', requirePermission('finance.view', 'finance.manage', 'finance.request'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listCashAccounts() });
}));

financeRouter.post('/cash', requirePermission('finance.manage'), books, validate({ body: cashWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createCashAccount(req.body) });
}));

financeRouter.get('/cash/:id/lines', requirePermission('finance.manage'), books, validate({ params: idParamSchema, query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const query = req.query as { to?: string };
  res.json({ data: await unclearedLines(Number(req.params.id), query.to ?? todayIso()) });
}));

financeRouter.post('/cash/:id/reconcile', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: reconcileSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await reconcile(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.get('/journals', requirePermission('finance.view', 'finance.manage'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listJournals() });
}));

financeRouter.post('/journals', requirePermission('finance.manage'), books, validate({ body: journalWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createJournal(req.auth!, req.body, actor(req)) });
}));

financeRouter.post('/journals/:id/reverse', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: reverseSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await reverseJournal(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.post('/petty', requirePermission('finance.manage'), books, validate({ body: pettySchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await postPettyExpense(req.auth!, req.body, actor(req)) });
}));

financeRouter.get('/payments', requirePermission('finance.view', 'finance.request'), asyncRoute(async (req, res) => {
  res.json({ data: await listPayments(req.auth!) });
}));

financeRouter.post('/payments', requirePermission('finance.request', 'finance.manage'), validate({ body: paymentWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createPayment(req.auth!, req.body, actor(req)) });
}));

financeRouter.post('/payments/:id/resubmit', requirePermission('finance.request', 'finance.manage'), validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await resubmitPayment(req.auth!, Number(req.params.id), actor(req)) });
}));

financeRouter.post('/payments/:id/pay', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: payExpenseSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await payRequest(req.auth!, Number(req.params.id), actor(req), req.body ?? {}) });
}));

financeRouter.get('/payments/:id/history', requirePermission('finance.view', 'finance.request'), validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await paymentHistory(Number(req.params.id)) });
}));

// Names of the company's active departments and branches, for the department and branch pickers on finance
// records. Finance books income and budgets for any department, so this is not limited to the viewer's own.
financeRouter.get('/lookups', requirePermission('finance.view', 'finance.request', 'finance.manage'), asyncRoute(async (_req, res) => {
  const companyId = await requireCompanyId(pool);
  const departments = await query<RowDataPacket[]>(pool, `SELECT id, name FROM departments WHERE company_id = ? AND status = 'active' ORDER BY name`, [companyId]);
  const branches = await query<RowDataPacket[]>(pool, `SELECT id, name FROM branches WHERE company_id = ? AND status = 'active' ORDER BY name`, [companyId]);
  res.json({ data: {
    departments: departments.map((row) => ({ id: Number(row.id), name: String(row.name) })),
    branches: branches.map((row) => ({ id: Number(row.id), name: String(row.name) })),
  } });
}));

// Income and revenue: recorded as a draft or confirmed at once; confirmed income can be refunded or reversed.
financeRouter.get('/income', requirePermission('finance.view', 'finance.manage'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listIncome() });
}));

financeRouter.get('/income/:id', requirePermission('finance.view', 'finance.manage'), books, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await getIncome(Number(req.params.id)) });
}));

financeRouter.post('/income', requirePermission('finance.manage'), books, validate({ body: incomeWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createIncome(req.auth!, req.body, actor(req)) });
}));

financeRouter.post('/income/:id/confirm', requirePermission('finance.manage'), books, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await confirmIncome(req.auth!, Number(req.params.id), actor(req)) });
}));

financeRouter.post('/income/:id/reverse', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: incomeReverseSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await reverseIncome(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.post('/income/:id/refunds', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: incomeRefundSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await refundIncome(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.post('/supplier-invoices/:id/post', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: supplierPostSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await postSupplierInvoice(req.auth!, Number(req.params.id), req.body.expenseAccountId, actor(req)) });
}));

financeRouter.get('/customers', requirePermission('finance.view', 'finance.manage'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listCustomers() });
}));

financeRouter.post('/customers', requirePermission('finance.manage'), books, validate({ body: customerWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createCustomer(req.auth!, req.body.name, actor(req)) });
}));

financeRouter.get('/customer-invoices', requirePermission('finance.view', 'finance.manage'), books, asyncRoute(async (_req, res) => {
  res.json({ data: await listCustomerInvoices() });
}));

financeRouter.post('/customer-invoices', requirePermission('finance.manage'), books, validate({ body: customerInvoiceSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createCustomerInvoice(req.auth!, req.body, actor(req)) });
}));

financeRouter.post('/customer-invoices/:id/receipts', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: receiptSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await receiveCustomerPayment(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.get('/budgets', requirePermission('finance.view', 'finance.request'), asyncRoute(async (req, res) => {
  res.json({ data: await listBudgets(req.auth!) });
}));

financeRouter.post('/budgets', requirePermission('finance.request', 'finance.manage'), validate({ body: budgetWriteSchema }), asyncRoute(async (req, res) => {
  res.status(201).json({ data: await createBudget(req.auth!, req.body, actor(req)) });
}));

financeRouter.post('/budgets/:id/submit', requirePermission('finance.request', 'finance.manage'), validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await submitBudget(req.auth!, Number(req.params.id), actor(req)) });
}));

financeRouter.post('/budgets/:id/revise', requirePermission('finance.manage'), books, validate({ params: idParamSchema, body: budgetReviseSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await reviseBudget(req.auth!, Number(req.params.id), req.body, actor(req)) });
}));

financeRouter.post('/budgets/:id/close', requirePermission('finance.manage'), books, validate({ params: idParamSchema }), asyncRoute(async (req, res) => {
  res.json({ data: await closeBudget(req.auth!, Number(req.params.id), actor(req)) });
}));

// Receipts, invoices and supporting papers on income, expenses and budgets. Attachments cannot be removed.
const documentTables = { income: 'income_records', expenses: 'payment_requests', budgets: 'budgets' } as const;
async function attachable(auth: AuthContext, entity: keyof typeof documentTables, id: number) {
  const owner = entity === 'income' ? 'recorded_by' : 'requester_user_id';
  const row = await queryOne<RowDataPacket>(pool, `SELECT ${owner} AS owner FROM ${documentTables[entity]} WHERE id = ?`, [id]);
  if (!row) throw notFound('Record');
  const finance = hasPermission(auth, 'finance.view') || hasPermission(auth, 'finance.manage');
  if (!finance && Number(row.owner) !== auth.userId) throw new HttpError(403, 'You cannot open this record.', 'FORBIDDEN');
  return row;
}

financeRouter.get('/:entity/:id/documents', requirePermission('finance.view', 'finance.request', 'finance.manage'), validate({ params: documentParams }), asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as keyof typeof documentTables;
  await attachable(req.auth!, entity, Number(req.params.id));
  res.json({ data: await listDocuments(pool, [{ type: documentEntities[entity], id: Number(req.params.id) }]) });
}));

financeRouter.post('/:entity/:id/documents', requirePermission('finance.request', 'finance.manage'), validate({ params: documentParams, body: documentBody }), asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as keyof typeof documentTables;
  const row = await attachable(req.auth!, entity, Number(req.params.id));
  if (Number(row.owner) !== req.auth!.userId && !hasPermission(req.auth!, 'finance.manage')) {
    throw new HttpError(403, 'Only the person who recorded this or accounts can add attachments.', 'FORBIDDEN');
  }
  const stored = await withTransaction(async (connection) => {
    const saved = await storeDocument(connection, { companyId: await requireCompanyId(connection), entityType: documentEntities[entity], entityId: Number(req.params.id), ...req.body, userId: req.auth!.userId });
    await writeAudit(connection, { userId: req.auth!.userId, action: 'finance.attachment.add', module: 'finance', entityType: documentEntities[entity], entityId: Number(req.params.id), newValue: { documentId: saved.id, fileName: saved.fileName, sha256: saved.sha256 }, ...requestMeta(req) });
    return saved;
  });
  res.status(201).json({ data: stored });
}));

financeRouter.get('/:entity/:id/documents/:documentId', requirePermission('finance.view', 'finance.request', 'finance.manage'), validate({ params: documentFileParams }), asyncRoute(async (req, res) => {
  const entity = String(req.params.entity) as keyof typeof documentTables;
  await attachable(req.auth!, entity, Number(req.params.id));
  const file = await documentContent(pool, Number(req.params.documentId), [{ type: documentEntities[entity], id: Number(req.params.id) }]);
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `${file.contentType.startsWith('image/') ? 'inline' : 'attachment'}; filename="${file.fileName.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.content);
}));

financeRouter.get('/reports', requirePermission('finance.view'), books, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  res.json({ data: await financeSummary(reportRange(req.query as { from?: string; to?: string; year?: number; quarter?: number; financialYear?: number })) });
}));

financeRouter.get('/reports.csv', requirePermission('finance.view'), books, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const summary = await financeSummary(reportRange(req.query as { from?: string; to?: string; year?: number; quarter?: number; financialYear?: number }));
  res.type('text/csv').send(financeSummaryToCsv(summary));
}));

financeRouter.get('/reports.xlsx', requirePermission('finance.view'), books, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const summary = await financeSummary(reportRange(req.query as { from?: string; to?: string; year?: number; quarter?: number; financialYear?: number }));
  await sendReport(res, 'xlsx', 'financial-report', `Financial report ${summary.from} to ${summary.to}`, financeReportTables(summary));
}));

financeRouter.get('/reports.pdf', requirePermission('finance.view'), books, validate({ query: reportQuerySchema }), asyncRoute(async (req, res) => {
  const summary = await financeSummary(reportRange(req.query as { from?: string; to?: string; year?: number; quarter?: number; financialYear?: number }));
  await sendReport(res, 'pdf', 'financial-report', `Financial report ${summary.from} to ${summary.to}`, financeReportTables(summary));
}));
