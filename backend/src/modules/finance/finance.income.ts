import type { RowDataPacket } from '../../database/rows';
import { pool } from '../../database/pool';
import { execute, query, queryOne, withTransaction, type Db } from '../../database/query';
import { writeAudit } from '../../services/auditService';
import { requireCompanyId } from '../../services/companyContext';
import type { AuthContext } from '../../types/auth';
import { HttpError, notFound } from '../../utils/httpError';
import { accountByCode, activeCash, cents, financeReference, fromCents, postJournal, postableAccount, type Actor } from './finance.service';

type PaymentMethod = 'cash' | 'bank_transfer' | 'mobile_money' | 'cheque';
type RevenueSource = 'sales' | 'services' | 'investment' | 'other';

/** The income account each revenue source posts to when none is chosen. */
const sourceAccounts: Record<RevenueSource, string> = { sales: '4000', services: '4100', investment: '4200', other: '4900' };

const today = () => new Date().toISOString().slice(0, 10);

function mapIncome(row: RowDataPacket) {
  return {
    id: Number(row.id),
    referenceNumber: String(row.reference_number),
    receiptNumber: row.receipt_number == null ? null : String(row.receipt_number),
    customerInvoiceId: row.customer_invoice_id == null ? null : Number(row.customer_invoice_id),
    invoiceNumber: row.invoice_number == null ? null : String(row.invoice_number),
    customerId: row.customer_id == null ? null : Number(row.customer_id),
    revenueDate: String(row.revenue_date).slice(0, 10),
    revenueSource: String(row.revenue_source),
    payerName: String(row.payer_name),
    description: String(row.description),
    departmentId: row.department_id == null ? null : Number(row.department_id),
    department: row.department_name == null ? null : String(row.department_name),
    branchId: row.branch_id == null ? null : Number(row.branch_id),
    branch: row.branch_name == null ? null : String(row.branch_name),
    paymentMethod: String(row.payment_method),
    cashAccountId: Number(row.cash_account_id),
    cashAccount: row.cash_name == null ? null : String(row.cash_name),
    incomeAccountId: Number(row.income_account_id),
    incomeAccount: row.income_account_name == null ? null : `${row.income_account_code} · ${row.income_account_name}`,
    amount: Number(row.amount),
    taxAmount: Number(row.tax_amount),
    netAmount: Number(row.net_amount),
    refundedAmount: Number(row.refunded_amount),
    transactionReference: row.transaction_reference == null ? null : String(row.transaction_reference),
    status: String(row.status),
    journalId: row.journal_id == null ? null : Number(row.journal_id),
    reversalReason: row.reversal_reason == null ? null : String(row.reversal_reason),
    recordedBy: row.recorded_by_name == null ? null : String(row.recorded_by_name),
    confirmedBy: row.confirmed_by_name == null ? null : String(row.confirmed_by_name),
    confirmedAt: row.confirmed_at ?? null,
    createdAt: row.created_at ?? null,
  };
}

const incomeSelect = `
  SELECT r.*, ci.reference_number AS invoice_number, d.name AS department_name, b.name AS branch_name,
         c.name AS cash_name, a.code AS income_account_code, a.name AS income_account_name,
         ru.username AS recorded_by_name, cu.username AS confirmed_by_name
  FROM income_records r
  LEFT JOIN customer_invoices ci ON ci.id = r.customer_invoice_id
  LEFT JOIN departments d ON d.id = r.department_id
  LEFT JOIN branches b ON b.id = r.branch_id
  LEFT JOIN cash_accounts c ON c.id = r.cash_account_id
  LEFT JOIN ledger_accounts a ON a.id = r.income_account_id
  LEFT JOIN users ru ON ru.id = r.recorded_by
  LEFT JOIN users cu ON cu.id = r.confirmed_by`;

export async function listIncome() {
  const rows = await query<RowDataPacket[]>(pool, `${incomeSelect} ORDER BY r.revenue_date DESC, r.id DESC LIMIT 300`);
  return rows.map(mapIncome);
}

export async function getIncome(id: number, db: Db = pool) {
  const row = await queryOne<RowDataPacket>(db, `${incomeSelect} WHERE r.id = ?`, [id]);
  if (!row) throw notFound('Income record');
  const refunds = await query<RowDataPacket[]>(
    db,
    `SELECT f.*, u.username FROM income_refunds f JOIN users u ON u.id = f.created_by WHERE f.income_record_id = ? ORDER BY f.id`,
    [id],
  );
  return {
    ...mapIncome(row),
    refunds: refunds.map((refund) => ({
      id: Number(refund.id),
      refundDate: String(refund.refund_date).slice(0, 10),
      amount: Number(refund.amount),
      paymentMethod: String(refund.payment_method),
      transactionReference: refund.transaction_reference == null ? null : String(refund.transaction_reference),
      reason: String(refund.reason),
      refundedBy: String(refund.username),
    })),
  };
}

export async function createIncome(auth: AuthContext, input: {
  revenueDate: string;
  revenueSource: RevenueSource;
  payerName?: string;
  customerId?: number | null;
  customerInvoiceId?: number | null;
  description: string;
  departmentId?: number | null;
  branchId?: number | null;
  paymentMethod: PaymentMethod;
  cashAccountId: number;
  incomeAccountId?: number | null;
  amount: number;
  taxAmount?: number;
  transactionReference?: string | null;
  confirm?: boolean;
}, actor: Actor) {
  return withTransaction(async (connection) => {
    const companyId = await requireCompanyId(connection);
    await activeCash(connection, companyId, input.cashAccountId);
    const taxAmount = input.taxAmount ?? 0;
    if (cents(taxAmount) >= cents(input.amount)) throw new HttpError(422, 'The tax must be less than the amount received.', 'INVALID_TAX');
    let customerId = input.customerId ?? null;
    let payerName = input.payerName?.trim() || '';
    let incomeAccountId: number;
    if (input.customerInvoiceId) {
      // Money against an invoice settles the receivable; the invoice already carried the income and any tax.
      const invoice = await queryOne<RowDataPacket>(
        connection,
        'SELECT i.*, c.name AS customer_name FROM customer_invoices i JOIN customers c ON c.id = i.customer_id WHERE i.id = ? AND i.company_id = ?',
        [input.customerInvoiceId, companyId],
      );
      if (!invoice || invoice.status !== 'open') throw new HttpError(422, 'Choose an open customer invoice.', 'INVOICE_NOT_OPEN');
      if (taxAmount > 0) throw new HttpError(422, 'Tax is charged on the invoice, not on the payment against it.', 'INVALID_TAX');
      if (cents(input.amount) > cents(invoice.outstanding)) throw new HttpError(422, 'The receipt is more than the amount outstanding.', 'OVER_RECEIPT');
      customerId = Number(invoice.customer_id);
      payerName = payerName || String(invoice.customer_name);
      incomeAccountId = Number((await accountByCode(connection, companyId, '4000')).id);
    } else {
      if (input.incomeAccountId) {
        await postableAccount(connection, companyId, input.incomeAccountId, 'income');
        incomeAccountId = input.incomeAccountId;
      } else {
        const fallback = await queryOne<RowDataPacket>(
          connection,
          `SELECT id FROM ledger_accounts WHERE company_id = ? AND code = ? AND status = 'active' AND account_type = 'income'`,
          [companyId, sourceAccounts[input.revenueSource]],
        );
        incomeAccountId = Number((fallback ?? await accountByCode(connection, companyId, '4000')).id);
      }
      if (customerId) {
        const customer = await queryOne<RowDataPacket>(connection, 'SELECT name FROM customers WHERE id = ? AND company_id = ?', [customerId, companyId]);
        if (!customer) throw new HttpError(422, 'Choose a customer.', 'INVALID_CUSTOMER');
        payerName = payerName || String(customer.name);
      }
    }
    if (payerName.length < 2) throw new HttpError(422, 'Enter who paid the money.', 'PAYER_REQUIRED');
    if (input.departmentId) {
      const department = await queryOne<RowDataPacket>(connection, 'SELECT id FROM departments WHERE id = ? AND company_id = ?', [input.departmentId, companyId]);
      if (!department) throw new HttpError(422, 'Choose a department.', 'INVALID_DEPARTMENT');
    }
    if (input.branchId) {
      const branch = await queryOne<RowDataPacket>(connection, 'SELECT id FROM branches WHERE id = ? AND company_id = ?', [input.branchId, companyId]);
      if (!branch) throw new HttpError(422, 'Choose a branch.', 'INVALID_BRANCH');
    }
    const reference = await financeReference(connection, 'income_record', 'REV');
    const created = await execute(
      connection,
      `INSERT INTO income_records (
         company_id, reference_number, customer_invoice_id, customer_id, revenue_date, revenue_source, payer_name, description,
         department_id, branch_id, payment_method, cash_account_id, income_account_id, amount, tax_amount, net_amount,
         transaction_reference, status, recorded_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
      [
        companyId, reference, input.customerInvoiceId ?? null, customerId, input.revenueDate, input.revenueSource, payerName, input.description,
        input.departmentId ?? null, input.branchId ?? null, input.paymentMethod, input.cashAccountId, incomeAccountId,
        fromCents(cents(input.amount)), fromCents(cents(taxAmount)), fromCents(cents(input.amount) - cents(taxAmount)),
        input.transactionReference ?? null, auth.userId,
      ],
    );
    await writeAudit(connection, {
      userId: actor.userId, action: 'income.record', module: 'finance', entityType: 'income_record', entityId: created.insertId,
      newValue: { reference, amount: input.amount, taxAmount, payerName, source: input.revenueSource },
      ipAddress: actor.ipAddress, userAgent: actor.userAgent,
    });
    if (input.confirm) await confirmIn(connection, auth, created.insertId, actor);
    return getIncome(created.insertId, connection);
  });
}

async function confirmIn(connection: Db, auth: AuthContext, id: number, actor: Actor) {
  const companyId = await requireCompanyId(connection);
  const record = await queryOne<RowDataPacket>(connection, 'SELECT * FROM income_records WHERE id = ? AND company_id = ? FOR UPDATE', [id, companyId]);
  if (!record) throw notFound('Income record');
  if (record.status !== 'draft') throw new HttpError(409, 'Only a draft can be confirmed.', 'NOT_DRAFT');
  const cash = await activeCash(connection, companyId, Number(record.cash_account_id));
  const amount = Number(record.amount);
  const memo = record.transaction_reference == null ? null : String(record.transaction_reference);
  const departmentId = record.department_id == null ? null : Number(record.department_id);
  let lines: Array<{ accountId: number; departmentId?: number | null; debit: number; credit: number; memo?: string | null }>;
  if (record.customer_invoice_id != null) {
    const invoice = await queryOne<RowDataPacket>(connection, 'SELECT * FROM customer_invoices WHERE id = ? FOR UPDATE', [record.customer_invoice_id]);
    if (!invoice || invoice.status !== 'open') throw new HttpError(409, 'The invoice is no longer open.', 'INVOICE_NOT_OPEN');
    if (cents(amount) > cents(invoice.outstanding)) throw new HttpError(422, 'The receipt is more than the amount outstanding.', 'OVER_RECEIPT');
    const receivable = await accountByCode(connection, companyId, '1100');
    lines = [
      { accountId: Number(cash.ledger_account_id), debit: amount, credit: 0, memo },
      { accountId: Number(receivable.id), debit: 0, credit: amount, memo: `Invoice ${invoice.reference_number}` },
    ];
  } else {
    lines = [
      { accountId: Number(cash.ledger_account_id), debit: amount, credit: 0, memo },
      { accountId: Number(record.income_account_id), departmentId, debit: 0, credit: Number(record.net_amount) },
    ];
    if (cents(record.tax_amount) > 0) {
      const taxes = await accountByCode(connection, companyId, '2100');
      lines.push({ accountId: Number(taxes.id), debit: 0, credit: Number(record.tax_amount), memo: 'Tax on income' });
    }
  }
  const receipt = await financeReference(connection, 'receipt', 'RCT');
  const journal = await postJournal(connection, {
    companyId,
    journalDate: String(record.revenue_date).slice(0, 10),
    description: `Income ${record.reference_number} from ${record.payer_name}`,
    sourceType: 'income_record',
    sourceId: id,
    userId: auth.userId,
    lines,
  }, actor);
  if (record.customer_invoice_id != null) {
    const invoice = await queryOne<RowDataPacket>(connection, 'SELECT outstanding FROM customer_invoices WHERE id = ?', [record.customer_invoice_id]);
    const outstanding = cents(invoice!.outstanding) - cents(amount);
    await execute(connection, 'UPDATE customer_invoices SET outstanding = ?, status = ? WHERE id = ?', [fromCents(outstanding), outstanding === 0 ? 'paid' : 'open', record.customer_invoice_id]);
    await execute(
      connection,
      'INSERT INTO customer_receipts (customer_invoice_id, cash_account_id, amount, received_on, journal_id, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [record.customer_invoice_id, record.cash_account_id, record.amount, String(record.revenue_date).slice(0, 10), journal.id, auth.userId],
    );
  }
  await execute(
    connection,
    `UPDATE income_records SET status = 'confirmed', receipt_number = ?, journal_id = ?, confirmed_by = ?, confirmed_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [receipt, journal.id, auth.userId, id],
  );
  await writeAudit(connection, {
    userId: actor.userId, action: 'income.confirm', module: 'finance', entityType: 'income_record', entityId: id,
    previousValue: { status: 'draft' }, newValue: { status: 'confirmed', receipt, journal: journal.referenceNumber },
    ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
}

export async function confirmIncome(auth: AuthContext, id: number, actor: Actor) {
  return withTransaction(async (connection) => {
    await confirmIn(connection, auth, id, actor);
    return getIncome(id, connection);
  });
}

/**
 * A draft is withdrawn without touching the books. A confirmed record is reversed with a journal that
 * mirrors the original, and money against an invoice is owed again.
 */
export async function reverseIncome(auth: AuthContext, id: number, input: { reason: string; reversalDate?: string }, actor: Actor) {
  return withTransaction(async (connection) => {
    const companyId = await requireCompanyId(connection);
    const record = await queryOne<RowDataPacket>(connection, 'SELECT * FROM income_records WHERE id = ? AND company_id = ? FOR UPDATE', [id, companyId]);
    if (!record) throw notFound('Income record');
    if (record.status === 'reversed') throw new HttpError(409, 'This record is already reversed.', 'ALREADY_REVERSED');
    if (cents(record.refunded_amount) > 0) throw new HttpError(409, 'Part of this income was refunded. Refund the rest instead of reversing it.', 'HAS_REFUNDS');
    let reversalJournalId: number | null = null;
    if (record.status === 'confirmed') {
      const original = await query<RowDataPacket[]>(connection, 'SELECT * FROM journal_lines WHERE journal_id = ? ORDER BY id', [record.journal_id]);
      const journal = await postJournal(connection, {
        companyId,
        journalDate: input.reversalDate ?? today(),
        description: `Reverse income ${record.reference_number}: ${input.reason}`.slice(0, 400),
        sourceType: 'income_record',
        sourceId: id,
        reversesJournalId: Number(record.journal_id),
        userId: auth.userId,
        lines: original.map((line) => ({
          accountId: Number(line.ledger_account_id),
          departmentId: line.department_id == null ? null : Number(line.department_id),
          debit: Number(line.credit),
          credit: Number(line.debit),
          memo: line.memo == null ? null : String(line.memo),
        })),
      }, actor);
      reversalJournalId = journal.id;
      if (record.customer_invoice_id != null) {
        await execute(
          connection,
          `UPDATE customer_invoices SET outstanding = outstanding + ?, status = 'open' WHERE id = ?`,
          [record.amount, record.customer_invoice_id],
        );
      }
    }
    await execute(
      connection,
      `UPDATE income_records SET status = 'reversed', reversal_journal_id = ?, reversal_reason = ?, reversed_by = ?, reversed_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [reversalJournalId, input.reason, auth.userId, id],
    );
    await writeAudit(connection, {
      userId: actor.userId, action: 'income.reverse', module: 'finance', entityType: 'income_record', entityId: id,
      previousValue: { status: record.status }, newValue: { status: 'reversed', reason: input.reason },
      ipAddress: actor.ipAddress, userAgent: actor.userAgent,
    });
    return getIncome(id, connection);
  });
}

/** Money paid back to the payer. The income, and its tax in proportion, come off the books. */
export async function refundIncome(auth: AuthContext, id: number, input: {
  amount: number;
  refundDate: string;
  cashAccountId?: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string | null;
  reason: string;
}, actor: Actor) {
  return withTransaction(async (connection) => {
    const companyId = await requireCompanyId(connection);
    const record = await queryOne<RowDataPacket>(connection, 'SELECT * FROM income_records WHERE id = ? AND company_id = ? FOR UPDATE', [id, companyId]);
    if (!record) throw notFound('Income record');
    if (record.status !== 'confirmed') throw new HttpError(409, 'Only confirmed income can be refunded.', 'NOT_CONFIRMED');
    const gross = cents(record.amount);
    const before = cents(record.refunded_amount);
    const refund = cents(input.amount);
    if (before + refund > gross) throw new HttpError(422, 'The refund is more than what is left of this income.', 'OVER_REFUND');
    const totalTax = cents(record.tax_amount);
    const taxShare = Math.round(((before + refund) * totalTax) / gross) - Math.round((before * totalTax) / gross);
    const cash = await activeCash(connection, companyId, input.cashAccountId ?? Number(record.cash_account_id));
    const lines: Array<{ accountId: number; departmentId?: number | null; debit: number; credit: number; memo?: string | null }> = [
      { accountId: Number(record.income_account_id), departmentId: record.department_id == null ? null : Number(record.department_id), debit: Number(fromCents(refund - taxShare)), credit: 0 },
    ];
    if (taxShare > 0) lines.push({ accountId: Number((await accountByCode(connection, companyId, '2100')).id), debit: Number(fromCents(taxShare)), credit: 0, memo: 'Tax on refund' });
    lines.push({ accountId: Number(cash.ledger_account_id), debit: 0, credit: Number(fromCents(refund)), memo: input.transactionReference ?? null });
    const journal = await postJournal(connection, {
      companyId,
      journalDate: input.refundDate,
      description: `Refund on ${record.reference_number}: ${input.reason}`.slice(0, 400),
      sourceType: 'income_refund',
      sourceId: id,
      userId: auth.userId,
      lines,
    }, actor);
    await execute(
      connection,
      `INSERT INTO income_refunds (income_record_id, refund_date, amount, cash_account_id, payment_method, transaction_reference, reason, journal_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.refundDate, fromCents(refund), cash.id, input.paymentMethod, input.transactionReference ?? null, input.reason, journal.id, auth.userId],
    );
    await execute(connection, 'UPDATE income_records SET refunded_amount = ? WHERE id = ?', [fromCents(before + refund), id]);
    await writeAudit(connection, {
      userId: actor.userId, action: 'income.refund', module: 'finance', entityType: 'income_record', entityId: id,
      newValue: { amount: fromCents(refund), reason: input.reason, journal: journal.referenceNumber },
      ipAddress: actor.ipAddress, userAgent: actor.userAgent,
    });
    return getIncome(id, connection);
  });
}
