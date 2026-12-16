import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ReportDownloads } from '../components/ReportDownloads';
import { Badge, Button, controlClass, ErrorText, Field, Modal, PageHeader, Stat, Table } from '../components/ui';
import { Attachments, ConfirmDialog, DataTable, FormModal, LoadState, PageTitle, send, useFarmAction, useFarmQuery, type Column, type FieldDef } from '../components/FarmKit';

function message(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The request failed.';
}

interface Account { id: number; code: string; name: string; accountType: string; status: string }
interface Cash { id: number; code: string; name: string; kind: string; status: string }
interface Journal { id: number; referenceNumber: string; journalDate: string; description: string; debit: number; sourceType: string | null }
interface FinanceReport {
  profitAndLoss: { income: number; expense: number; net: number };
  balanceSheet: { assets: number; liabilities: number; equity: number; currentEarnings: number };
  payables: Array<{ name: string; invoiceNumber: string; outstanding: number }>;
  receivables: Array<{ name: string; referenceNumber: string; outstanding: number }>;
  budgets: Array<{ department: string; account: string; amount: number; actual: number }>;
  departmentalExpenditure: Array<{ department: string; amount: number }>;
}

function useList<T>(key: string, path: string) {
  return useQuery({ queryKey: [key], queryFn: () => api<{ data: T }>(path) });
}

export function LedgerPage() {
  const { can } = useAuth();
  const client = useQueryClient();
  const accounts = useList<Account[]>('ledger-accounts', '/v1/finance/accounts');
  const journals = useList<Journal[]>('journals', '/v1/finance/journals');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const options = (accounts.data?.data ?? []).filter((row) => row.status === 'active').map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }));
  const post = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('/v1/finance/journals', {
      method: 'POST',
      body: JSON.stringify({
        journalDate: body.journalDate,
        description: body.description,
        lines: [
          { accountId: Number(body.debitAccountId), debit: Number(body.amount), credit: 0 },
          { accountId: Number(body.creditAccountId), debit: 0, credit: Number(body.amount) },
        ],
      }),
    }),
    onSuccess: async () => {
      setError('');
      setPosting(false);
      await client.invalidateQueries({ queryKey: ['journals'] });
    },
    onError: (reason) => setError(message(reason)),
  });
  const journalColumns: Column<Journal>[] = [
    { header: 'Reference', cell: (row) => <span className="font-semibold text-navy">{row.referenceNumber}</span>, className: 'whitespace-nowrap' },
    { header: 'Date', cell: (row) => row.journalDate, className: 'whitespace-nowrap' },
    { header: 'Description', cell: (row) => row.description },
    { header: 'Source', cell: (row) => words(row.sourceType ?? 'manual') },
    { header: 'Amount', cell: (row) => money(row.debit), className: 'text-right tabular-nums' },
  ];
  const accountColumns: Column<Account>[] = [
    { header: 'Code', cell: (row) => <span className="font-semibold text-navy">{row.code}</span> },
    { header: 'Account', cell: (row) => row.name },
    { header: 'Type', cell: (row) => <Badge value={row.accountType} /> },
    { header: 'Status', cell: (row) => <Badge value={row.status} /> },
  ];
  return (
    <section>
      <PageTitle section="Financial management" title="Ledger" description="Every journal must balance. A posted amount stays in the books. A correction is a reversing journal, not an edit."
        action={can('finance.manage') ? <Button onClick={() => { setError(''); setPosting(true); }}>Post journal</Button> : undefined} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-2">
          <h2 className="font-semibold text-ink">Journals</h2>
          <DataTable rows={journals.data?.data} columns={journalColumns} loading={journals.isLoading} error={journals.error}
            search={(row) => `${row.referenceNumber} ${row.description}`} />
        </div>
        <div className="grid content-start gap-2">
          <h2 className="font-semibold text-ink">Chart of accounts</h2>
          <DataTable rows={accounts.data?.data} columns={accountColumns} loading={accounts.isLoading} error={accounts.error} pageSize={25}
            search={(row) => `${row.code} ${row.name}`} />
        </div>
      </div>
      {posting ? (
        <FormModal title="Post journal" submitLabel="Post journal" onClose={() => setPosting(false)} pending={post.isPending} error={error}
          initial={{ journalDate: todayDate() }}
          fields={[
            { name: 'journalDate', label: 'Date', type: 'date', required: true },
            { name: 'amount', label: 'Amount', type: 'number', required: true, step: '0.01' },
            { name: 'debitAccountId', label: 'Debit account', type: 'select', required: true, options },
            { name: 'creditAccountId', label: 'Credit account', type: 'select', required: true, options },
            { name: 'description', label: 'Description', type: 'textarea', required: true },
          ]}
          onSubmit={(body) => post.mutate(body)} />
      ) : null}
    </section>
  );
}

export function FinanceReportsPage() {
  const [mode, setMode] = useState('dates');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [quarter, setQuarter] = useState('1');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = new URLSearchParams();
  if (mode === 'quarter') {
    params.set('year', year);
    params.set('quarter', quarter);
  } else if (mode === 'year') params.set('year', year);
  else if (mode === 'financial') params.set('financialYear', year);
  else {
    if (from) params.set('from', from);
    if (to) params.set('to', to);
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const report = useQuery({ queryKey: ['finance-report', suffix], queryFn: () => api<{ data: FinanceReport }>(`/v1/finance/reports${suffix}`) });
  const data = report.data?.data;
  return (
    <section>
      <PageHeader title="Financial reports" description="Profit and loss is the period. The balance sheet is the position at the end of that period, with current earnings kept separate from equity so the books still balance. The financial year runs January to December." action={<ReportDownloads base={`/api/v1/finance/reports${suffix}`} />} />
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="Period">
          <select className={controlClass} value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="dates">Custom dates</option>
            <option value="quarter">Quarter</option>
            <option value="year">Calendar year</option>
            <option value="financial">Financial year</option>
          </select>
        </Field>
        {mode === 'dates' ? (
          <>
            <Field label="From"><input className={controlClass} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="To"><input className={controlClass} type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          </>
        ) : (
          <Field label="Year"><input className={controlClass} value={year} onChange={(event) => setYear(event.target.value)} /></Field>
        )}
        {mode === 'quarter' ? (
          <Field label="Quarter">
            <select className={controlClass} value={quarter} onChange={(event) => setQuarter(event.target.value)}>
              <option value="1">Q1</option>
              <option value="2">Q2</option>
              <option value="3">Q3</option>
              <option value="4">Q4</option>
            </select>
          </Field>
        ) : null}
      </div>
      {report.isError ? <ErrorText>{message(report.error)}</ErrorText> : null}
      {data ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-line bg-white shadow-sm px-4 py-4"><div className="text-sm text-slate-500">Income</div><div className="mt-1 text-2xl font-semibold">{data.profitAndLoss.income.toFixed(2)}</div></article>
            <article className="rounded-2xl border border-line bg-white shadow-sm px-4 py-4"><div className="text-sm text-slate-500">Expense</div><div className="mt-1 text-2xl font-semibold">{data.profitAndLoss.expense.toFixed(2)}</div></article>
            <article className="rounded-2xl border border-line bg-white shadow-sm px-4 py-4"><div className="text-sm text-slate-500">Net</div><div className="mt-1 text-2xl font-semibold">{data.profitAndLoss.net.toFixed(2)}</div></article>
          </div>
          <h2 className="mb-2 font-semibold">Departmental expenditure</h2>
          <div className="mb-4 grid gap-2">
            {data.departmentalExpenditure.map((row) => <article key={row.department} className="rounded-2xl border border-line bg-white shadow-sm px-4 py-3 text-sm">{row.department} · {row.amount.toFixed(2)}</article>)}
            {data.departmentalExpenditure.length === 0 ? <p className="text-sm text-slate-500">No departmental expense in this period.</p> : null}
          </div>
          <h2 className="mb-2 font-semibold">Payables</h2>
          <div className="mb-4 grid gap-2">
            {data.payables.map((row) => <article key={row.invoiceNumber} className="rounded-2xl border border-line bg-white shadow-sm px-4 py-3 text-sm">{row.name} · {row.invoiceNumber} · {row.outstanding.toFixed(2)}</article>)}
            {data.payables.length === 0 ? <p className="text-sm text-slate-500">No open supplier balances.</p> : null}
          </div>
          <h2 className="mb-2 font-semibold">Receivables</h2>
          <div className="grid gap-2">
            {data.receivables.map((row) => <article key={row.referenceNumber} className="rounded-2xl border border-line bg-white shadow-sm px-4 py-3 text-sm">{row.name} · {row.referenceNumber} · {row.outstanding.toFixed(2)}</article>)}
            {data.receivables.length === 0 ? <p className="text-sm text-slate-500">No open customer balances.</p> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

// ---- Income, expenses and budgets: tables of records, landscape forms, and a detail dialog per record ----

interface Option { id: number; name: string }
interface IncomeRecord {
  id: number; referenceNumber: string; receiptNumber: string | null; customerInvoiceId: number | null; invoiceNumber: string | null;
  revenueDate: string; revenueSource: string; payerName: string; description: string; department: string | null; branch: string | null;
  paymentMethod: string; cashAccount: string | null; incomeAccount: string | null; amount: number; taxAmount: number; netAmount: number;
  refundedAmount: number; transactionReference: string | null; status: string; reversalReason: string | null; recordedBy: string | null;
  confirmedBy: string | null; confirmedAt: string | null;
  refunds?: Array<{ id: number; refundDate: string; amount: number; paymentMethod: string; transactionReference: string | null; reason: string; refundedBy: string }>;
}
interface Expense {
  id: number; referenceNumber: string; payee: string; purpose: string; amount: number; taxAmount: number; expenseDate: string | null;
  status: string; approvalStatus: string; paymentStatus: string; amountPaid: number; outstanding: number; paymentDate: string | null;
  paymentMethod: string | null; documentNumber: string | null; budgetId: number | null; budget: string | null; approvalRequestId: number | null;
  supplierInvoiceId: number | null; cashAccountId: number; cashAccount: string | null; category: string | null; department: string | null;
  branch: string | null; requestedBy: string | null; approvedBy: string | null; approvedAt: string | null; createdAt: string | null;
}
interface BudgetRecord {
  id: number; referenceNumber: string; name: string; category: string; department: string | null; account: string | null; budgetYear: number;
  amount: number; revisedAmount: number | null; revisionReason: string | null; purpose: string; status: string; preparedBy: string | null;
  approvedBy: string | null; approvedAt: string | null; approvalRequestId: number | null;
  allocation: number; spent: number; committed: number; pending: number; available: number;
}
interface CustomerInvoice { id: number; referenceNumber: string; customerName: string; outstanding: number; status: string }

const methods = [
  { value: 'cash', label: 'Cash' }, { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'mobile_money', label: 'Mobile money' }, { value: 'cheque', label: 'Cheque' },
];
const money = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const words = (value: string | null | undefined) => (value ? value.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase()) : '—');
const when = (value: string | null | undefined) => (value ? new Date(value).toLocaleString() : '—');
const todayDate = () => new Date().toISOString().slice(0, 10);

/** Label and value pairs for a record's detail dialog, three across. */
function Facts({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</dt>
          <dd className="mt-0.5 break-words text-ink">{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function useOptions() {
  const accounts = useFarmQuery<Account[]>('/finance/accounts');
  const cash = useFarmQuery<Cash[]>('/finance/cash');
  const lookups = useFarmQuery<{ departments: Option[]; branches: Option[] }>('/finance/lookups');
  const active = (accounts.data ?? []).filter((row) => row.status === 'active');
  return {
    income: active.filter((row) => row.accountType === 'income').map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` })),
    expense: active.filter((row) => row.accountType === 'expense').map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` })),
    cash: (cash.data ?? []).filter((row) => row.status === 'active').map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` })),
    departments: (lookups.data?.departments ?? []).map((row) => ({ value: row.id, label: row.name })),
    branches: (lookups.data?.branches ?? []).map((row) => ({ value: row.id, label: row.name })),
  };
}

/** A printable receipt in a new window. Every value is escaped before it is written into the page. */
function printReceipt(record: IncomeRecord, company: string) {
  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  const row = (name: string, value: string) => `<tr><th>${escape(name)}</th><td>${escape(value)}</td></tr>`;
  const win = window.open('', '_blank', 'width=820,height=900');
  if (!win) return;
  win.document.write(`<!doctype html><html><head><title>Receipt ${escape(record.receiptNumber ?? record.referenceNumber)}</title>
<style>body{font-family:Arial,sans-serif;color:#0f172a;margin:40px}h1{margin:0;font-size:22px}h2{margin:4px 0 24px;font-size:15px;color:#475569;font-weight:normal}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:14px}th{width:38%;color:#475569;font-weight:600}
.total td,.total th{font-size:16px;font-weight:700;color:#0f172a}.foot{margin-top:40px;font-size:12px;color:#64748b}@media print{button{display:none}}</style></head><body>
<h1>${escape(company)}</h1><h2>Official receipt ${escape(record.receiptNumber ?? '')}</h2><table>
${row('Revenue ID', record.referenceNumber)}${row('Date received', record.revenueDate)}${row('Received from', record.payerName)}
${row('Description', record.description)}${record.invoiceNumber ? row('Invoice', record.invoiceNumber) : ''}${row('Payment method', words(record.paymentMethod))}
${row('Paid into', record.cashAccount ?? '')}${record.transactionReference ? row('Transaction reference', record.transactionReference) : ''}
${row('Amount before tax', money(record.netAmount))}${row('Tax', money(record.taxAmount))}<tr class="total"><th>Total received</th><td>${escape(money(record.amount))}</td></tr>
</table><p class="foot">Recorded by ${escape(record.recordedBy ?? '')}${record.confirmedBy ? ` · confirmed by ${escape(record.confirmedBy)}` : ''}</p>
<button onclick="window.print()">Print</button></body></html>`);
  win.document.close();
  win.focus();
}

export function IncomePage() {
  const { can, user } = useAuth();
  const options = useOptions();
  const income = useFarmQuery<IncomeRecord[]>('/finance/income');
  const invoices = useFarmQuery<CustomerInvoice[]>('/finance/customer-invoices');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const create = useFarmAction((body: Record<string, unknown>) => send('/finance/income', 'POST', body), { onDone: () => setCreating(false), extraKeys: [['journals']] });
  const manage = can('finance.manage');
  const rows = income.data ?? [];
  const month = todayDate().slice(0, 7);
  const confirmedThisMonth = rows.filter((row) => row.status === 'confirmed' && row.revenueDate.startsWith(month)).reduce((sum, row) => sum + row.amount - row.refundedAmount, 0);
  const fields: FieldDef[] = [
    { name: 'revenueDate', label: 'Revenue date', type: 'date', required: true },
    { name: 'revenueSource', label: 'Revenue source', type: 'select', required: true, options: [{ value: 'sales', label: 'Sales' }, { value: 'services', label: 'Services' }, { value: 'investment', label: 'Investment' }, { value: 'other', label: 'Other' }] },
    { name: 'payerName', label: 'Customer / payer', help: 'Filled from the invoice when one is chosen.' },
    { name: 'customerInvoiceId', label: 'Related invoice', type: 'select', options: (invoices.data ?? []).filter((row) => row.status === 'open').map((row) => ({ value: row.id, label: `${row.referenceNumber} · ${row.customerName} · ${money(row.outstanding)} due` })) },
    { name: 'departmentId', label: 'Department', type: 'select', options: options.departments },
    { name: 'branchId', label: 'Branch', type: 'select', options: options.branches },
    { name: 'paymentMethod', label: 'Payment method', type: 'select', required: true, options: methods },
    { name: 'cashAccountId', label: 'Bank account', type: 'select', required: true, options: options.cash },
    { name: 'incomeAccountId', label: 'Income account', type: 'select', options: options.income, help: 'Left blank, the account for the revenue source is used.' },
    { name: 'amount', label: 'Amount received (gross)', type: 'number', required: true, step: '0.01' },
    { name: 'taxAmount', label: 'Tax amount', type: 'number', step: '0.01', help: 'Net amount = amount − tax.' },
    { name: 'transactionReference', label: 'Transaction reference' },
    { name: 'description', label: 'Description', type: 'textarea', required: true },
    { name: 'confirm', label: 'Confirm now: post to the ledger and issue a receipt number', type: 'checkbox', wide: true },
  ];
  const columns: Column<IncomeRecord>[] = [
    { header: 'Revenue ID', cell: (row) => <span className="font-semibold text-navy">{row.referenceNumber}</span>, className: 'whitespace-nowrap' },
    { header: 'Date', cell: (row) => row.revenueDate, className: 'whitespace-nowrap' },
    { header: 'Payer', cell: (row) => row.payerName },
    { header: 'Source', cell: (row) => words(row.revenueSource) },
    { header: 'Method', cell: (row) => words(row.paymentMethod), className: 'whitespace-nowrap' },
    { header: 'Amount', cell: (row) => money(row.amount), className: 'text-right tabular-nums' },
    { header: 'Tax', cell: (row) => money(row.taxAmount), className: 'text-right tabular-nums' },
    { header: 'Net', cell: (row) => money(row.netAmount), className: 'text-right tabular-nums' },
    { header: 'Receipt', cell: (row) => row.receiptNumber ?? '—', className: 'whitespace-nowrap' },
    { header: 'Status', cell: (row) => <Badge value={row.refundedAmount > 0 && row.status === 'confirmed' ? 'part refunded' : row.status} /> },
  ];
  return (
    <section>
      <PageTitle section="Financial management" title="Income & Revenue" description="Every amount the company receives. A draft is checked first; confirming posts it to the ledger and gives it a receipt number. Mistakes are reversed; money paid back is a refund."
        action={manage ? <Button onClick={() => setCreating(true)}>Record income</Button> : undefined} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Received this month" value={money(confirmedThisMonth)} hint="Confirmed, less refunds" />
        <Stat label="Drafts to confirm" value={rows.filter((row) => row.status === 'draft').length} />
        <Stat label="Refunded" value={money(rows.reduce((sum, row) => sum + row.refundedAmount, 0))} />
      </div>
      <DataTable rows={rows} columns={columns} loading={income.isLoading} error={income.error} onRowClick={(row) => setOpenId(row.id)}
        search={(row) => `${row.referenceNumber} ${row.payerName} ${row.description} ${row.receiptNumber ?? ''} ${row.transactionReference ?? ''}`}
        filters={[{ label: 'Status', options: [{ value: 'draft', label: 'Draft' }, { value: 'confirmed', label: 'Confirmed' }, { value: 'reversed', label: 'Reversed' }], match: (row, value) => row.status === value }]} />
      {creating ? (
        <FormModal wide title="Record income" fields={fields} initial={{ revenueDate: todayDate(), paymentMethod: 'bank_transfer', confirm: false }}
          submitLabel="Save" onClose={() => setCreating(false)} onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} />
      ) : null}
      {openId ? <IncomeDetail id={openId} manage={manage} company={user?.company?.name ?? ''} cashOptions={options.cash} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

function IncomeDetail({ id, manage, company, cashOptions, onClose }: { id: number; manage: boolean; company: string; cashOptions: Array<{ value: number; label: string }>; onClose: () => void }) {
  const record = useFarmQuery<IncomeRecord>(`/finance/income/${id}`);
  const [action, setAction] = useState<'reverse' | 'refund' | null>(null);
  const confirm = useFarmAction(() => send(`/finance/income/${id}/confirm`, 'POST'), { extraKeys: [['journals']] });
  const reverse = useFarmAction((reason: string) => send(`/finance/income/${id}/reverse`, 'POST', { reason }), { onDone: () => setAction(null), extraKeys: [['journals']] });
  const refund = useFarmAction((body: Record<string, unknown>) => send(`/finance/income/${id}/refunds`, 'POST', body), { onDone: () => setAction(null), extraKeys: [['journals']] });
  const row = record.data;
  return (
    <Modal wide title={row ? `Income ${row.referenceNumber}` : 'Income'} onClose={onClose}>
      <LoadState loading={record.isLoading} error={record.error}>
        {row ? (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge value={row.status} />
              {row.receiptNumber ? <span className="text-sm font-semibold text-navy">Receipt {row.receiptNumber}</span> : null}
              <div className="ml-auto flex flex-wrap gap-2">
                {row.status === 'confirmed' ? <Button variant="secondary" onClick={() => printReceipt(row, company)}>Print receipt</Button> : null}
                {manage && row.status === 'draft' ? <Button onClick={() => confirm.mutate(undefined)} disabled={confirm.isPending}>Confirm and post</Button> : null}
                {manage && row.status === 'confirmed' && row.refundedAmount < row.amount ? <Button variant="secondary" onClick={() => setAction('refund')}>Record refund</Button> : null}
                {manage && row.status !== 'reversed' && row.refundedAmount === 0 ? <Button variant="danger" onClick={() => setAction('reverse')}>{row.status === 'draft' ? 'Withdraw draft' : 'Reverse'}</Button> : null}
              </div>
            </div>
            {confirm.error ? <ErrorText>{confirm.error}</ErrorText> : null}
            <Facts items={[
              ['Revenue date', row.revenueDate], ['Revenue source', words(row.revenueSource)], ['Customer / payer', row.payerName],
              ['Invoice', row.invoiceNumber ?? '—'], ['Department', row.department ?? '—'], ['Branch', row.branch ?? '—'],
              ['Payment method', words(row.paymentMethod)], ['Bank account', row.cashAccount], ['Income account', row.incomeAccount],
              ['Amount (gross)', money(row.amount)], ['Tax', money(row.taxAmount)], ['Net amount', money(row.netAmount)],
              ['Refunded', money(row.refundedAmount)], ['Transaction reference', row.transactionReference ?? '—'], ['Recorded by', row.recordedBy],
              ['Confirmed by', row.confirmedBy ? `${row.confirmedBy} · ${when(row.confirmedAt)}` : '—'],
              ['Description', row.description], ...(row.reversalReason ? [['Reversal reason', row.reversalReason] as [string, ReactNode]] : []),
            ]} />
            {row.refunds && row.refunds.length > 0 ? (
              <div className="grid gap-2">
                <div className="text-sm font-semibold text-ink">Refunds</div>
                <Table columns={['Date', 'Amount', 'Method', 'Reference', 'Reason', 'By']}
                  rows={row.refunds.map((item) => [item.refundDate, money(item.amount), words(item.paymentMethod), item.transactionReference ?? '—', item.reason, item.refundedBy])} />
              </div>
            ) : null}
            <Attachments id={id} path={`/finance/income/${id}/documents`} canAdd={manage} title="Receipts and supporting documents" />
          </div>
        ) : null}
      </LoadState>
      {action === 'reverse' && row ? (
        <ConfirmDialog danger title={row.status === 'draft' ? 'Withdraw draft' : 'Reverse income'} confirmLabel={row.status === 'draft' ? 'Withdraw' : 'Reverse'}
          message={row.status === 'draft' ? 'The draft is kept as reversed and never reaches the ledger.' : 'A journal that mirrors the original is posted. Money against an invoice is owed again.'}
          reasonLabel="Reason" reasonRequired onConfirm={(reason) => reverse.mutate(reason)} onClose={() => setAction(null)} pending={reverse.isPending} error={reverse.error} />
      ) : null}
      {action === 'refund' && row ? (
        <FormModal title="Record refund" onClose={() => setAction(null)} pending={refund.isPending} error={refund.error} submitLabel="Post refund"
          note={`Up to ${money(row.amount - row.refundedAmount)} can still be refunded. The tax comes off in proportion.`}
          initial={{ refundDate: todayDate(), paymentMethod: row.paymentMethod, amount: row.amount - row.refundedAmount }}
          fields={[
            { name: 'amount', label: 'Amount', type: 'number', required: true, step: '0.01' },
            { name: 'refundDate', label: 'Refund date', type: 'date', required: true },
            { name: 'paymentMethod', label: 'Payment method', type: 'select', required: true, options: methods },
            { name: 'cashAccountId', label: 'Paid from', type: 'select', options: cashOptions, help: 'Left blank, the account the money came into.' },
            { name: 'transactionReference', label: 'Transaction reference' },
            { name: 'reason', label: 'Reason', type: 'textarea', required: true },
          ]}
          onSubmit={(body) => refund.mutate(body)} />
      ) : null}
    </Modal>
  );
}

export function PaymentsPage() {
  const { can } = useAuth();
  const options = useOptions();
  const expenses = useFarmQuery<Expense[]>('/finance/payments');
  const budgets = useFarmQuery<BudgetRecord[]>('/finance/budgets');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const create = useFarmAction((body: Record<string, unknown>) => send('/finance/payments', 'POST', body), { onDone: () => setCreating(false), extraKeys: [['approvals']] });
  const rows = expenses.data ?? [];
  const fields: FieldDef[] = [
    { name: 'expenseDate', label: 'Date', type: 'date', required: true },
    { name: 'expenseAccountId', label: 'Expense category', type: 'select', required: true, options: options.expense },
    { name: 'payee', label: 'Supplier / payee', required: true },
    { name: 'amount', label: 'Amount', type: 'number', required: true, step: '0.01' },
    { name: 'taxAmount', label: 'Tax', type: 'number', step: '0.01', help: 'Recoverable tax included in the amount.' },
    { name: 'paymentMethod', label: 'Payment method', type: 'select', options: methods },
    { name: 'cashAccountId', label: 'Payment account', type: 'select', required: true, options: options.cash },
    { name: 'documentNumber', label: 'Invoice / receipt number' },
    { name: 'budgetId', label: 'Budget code', type: 'select', options: (budgets.data ?? []).filter((row) => row.status === 'approved').map((row) => ({ value: row.id, label: `${row.referenceNumber} · ${row.name} · ${money(row.available)} left` })), help: 'Left blank, your department’s budget for this category is used.' },
    { name: 'purpose', label: 'Expense description', type: 'textarea', required: true },
  ];
  const columns: Column<Expense>[] = [
    { header: 'Expense ID', cell: (row) => <span className="font-semibold text-navy">{row.referenceNumber}</span>, className: 'whitespace-nowrap' },
    { header: 'Date', cell: (row) => row.expenseDate ?? '—', className: 'whitespace-nowrap' },
    { header: 'Category', cell: (row) => row.category ?? '—' },
    { header: 'Payee', cell: (row) => row.payee },
    { header: 'Department', cell: (row) => row.department ?? '—' },
    { header: 'Amount', cell: (row) => money(row.amount), className: 'text-right tabular-nums' },
    { header: 'Approval', cell: (row) => <Badge value={row.approvalStatus} /> },
    { header: 'Payment', cell: (row) => <Badge value={row.paymentStatus} /> },
    { header: 'Outstanding', cell: (row) => money(row.outstanding), className: 'text-right tabular-nums' },
  ];
  return (
    <section>
      <PageTitle section="Financial management" title="Expenses" description="Every request to spend. Approval and payment are tracked apart: an approved expense can wait to be paid, or be paid in parts. Spending charged to a budget cannot go past what the budget has left."
        action={can('finance.request') || can('finance.manage') ? <Button onClick={() => setCreating(true)}>New expense</Button> : undefined} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Awaiting approval" value={rows.filter((row) => row.approvalStatus === 'pending').length} />
        <Stat label="Approved, not fully paid" value={rows.filter((row) => row.approvalStatus === 'approved' && row.paymentStatus !== 'paid').length} />
        <Stat label="Owed on approved expenses" value={money(rows.filter((row) => row.approvalStatus === 'approved').reduce((sum, row) => sum + row.outstanding, 0))} />
      </div>
      <DataTable rows={rows} columns={columns} loading={expenses.isLoading} error={expenses.error} onRowClick={(row) => setOpenId(row.id)}
        search={(row) => `${row.referenceNumber} ${row.payee} ${row.purpose} ${row.documentNumber ?? ''}`}
        filters={[
          { label: 'Approval', options: ['pending', 'returned', 'approved', 'rejected', 'cancelled'].map((value) => ({ value, label: words(value) })), match: (row, value) => row.approvalStatus === value },
          { label: 'Payment', options: ['unpaid', 'partially_paid', 'paid'].map((value) => ({ value, label: words(value) })), match: (row, value) => row.paymentStatus === value },
        ]} />
      {creating ? (
        <FormModal wide title="New expense" fields={fields} initial={{ expenseDate: todayDate() }} submitLabel="Submit for approval"
          note="The department and branch are taken from your employee record. The request follows the payment approval route."
          onClose={() => setCreating(false)} onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} />
      ) : null}
      {openId ? <ExpenseDetail expense={rows.find((row) => row.id === openId)} cashOptions={options.cash} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

function ExpenseDetail({ expense, cashOptions, onClose }: { expense?: Expense; cashOptions: Array<{ value: number; label: string }>; onClose: () => void }) {
  const { can } = useAuth();
  const id = expense?.id ?? 0;
  const history = useFarmQuery<Array<{ id: number; amount: number; paidOn: string; cashAccount: string; paymentMethod: string | null; transactionReference: string | null; journalReference: string; paidBy: string }>>(`/finance/payments/${id}/history`, Boolean(expense));
  const [paying, setPaying] = useState(false);
  const pay = useFarmAction((body: Record<string, unknown>) => send(`/finance/payments/${id}/pay`, 'POST', body), { onDone: () => setPaying(false), extraKeys: [['journals']] });
  const resubmit = useFarmAction(() => send(`/finance/payments/${id}/resubmit`, 'POST'), { extraKeys: [['approvals']] });
  if (!expense) return null;
  const manage = can('finance.manage');
  return (
    <Modal wide title={`Expense ${expense.referenceNumber}`} onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase text-slate-500">Approval</span><Badge value={expense.approvalStatus} />
          <span className="ml-2 text-xs font-semibold uppercase text-slate-500">Payment</span><Badge value={expense.paymentStatus} />
          <div className="ml-auto flex flex-wrap gap-2">
            {expense.approvalRequestId ? <Link className="inline-flex h-10 items-center rounded-xl border border-line px-3 text-sm font-semibold text-pine hover:bg-canvas" to={`/approvals/${expense.approvalRequestId}`}>Approval history</Link> : null}
            {expense.approvalStatus === 'returned' ? <Button variant="secondary" onClick={() => resubmit.mutate(undefined)} disabled={resubmit.isPending}>Resubmit</Button> : null}
            {manage && expense.approvalStatus === 'approved' && expense.paymentStatus !== 'paid' ? <Button onClick={() => setPaying(true)}>Record payment</Button> : null}
          </div>
        </div>
        {resubmit.error ? <ErrorText>{resubmit.error}</ErrorText> : null}
        <Facts items={[
          ['Date', expense.expenseDate], ['Expense category', expense.category], ['Supplier / payee', expense.payee],
          ['Department', expense.department], ['Branch', expense.branch ?? '—'], ['Requested by', expense.requestedBy],
          ['Amount', money(expense.amount)], ['Tax', money(expense.taxAmount)], ['Payment method', words(expense.paymentMethod)],
          ['Payment account', expense.cashAccount], ['Invoice / receipt number', expense.documentNumber ?? '—'], ['Budget code', expense.budget ?? 'Unbudgeted'],
          ['Approved by', expense.approvedBy ? `${expense.approvedBy} · ${when(expense.approvedAt)}` : '—'], ['Paid so far', money(expense.amountPaid)],
          ['Outstanding', money(expense.outstanding)], ['Payment date', expense.paymentDate ?? '—'], ['Expense description', expense.purpose],
        ]} />
        {history.data && history.data.length > 0 ? (
          <div className="grid gap-2">
            <div className="text-sm font-semibold text-ink">Payments</div>
            <Table columns={['Date', 'Amount', 'From', 'Method', 'Reference', 'Journal', 'Paid by']}
              rows={history.data.map((item) => [item.paidOn, money(item.amount), item.cashAccount, words(item.paymentMethod), item.transactionReference ?? '—', item.journalReference, item.paidBy])} />
          </div>
        ) : null}
        <Attachments id={id} path={`/finance/expenses/${id}/documents`} canAdd={manage || can('finance.request')} title="Receipts and supporting documents" />
      </div>
      {paying ? (
        <FormModal title="Record payment" onClose={() => setPaying(false)} pending={pay.isPending} error={pay.error} submitLabel="Post payment"
          note={`${money(expense.outstanding)} is still owed. Pay all of it or part of it.`}
          initial={{ amount: expense.outstanding, paidOn: todayDate(), paymentMethod: expense.paymentMethod ?? '', cashAccountId: expense.cashAccountId }}
          fields={[
            { name: 'amount', label: 'Amount', type: 'number', required: true, step: '0.01' },
            { name: 'paidOn', label: 'Payment date', type: 'date', required: true },
            { name: 'cashAccountId', label: 'Paid from', type: 'select', required: true, options: cashOptions },
            { name: 'paymentMethod', label: 'Payment method', type: 'select', options: methods },
            { name: 'transactionReference', label: 'Transaction reference', wide: true },
          ]}
          onSubmit={(body) => pay.mutate(body)} />
      ) : null}
    </Modal>
  );
}

export function BudgetsPage() {
  const { can } = useAuth();
  const options = useOptions();
  const budgets = useFarmQuery<BudgetRecord[]>('/finance/budgets');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const create = useFarmAction((body: Record<string, unknown>) => send('/finance/budgets', 'POST', body), { onDone: () => setCreating(false), extraKeys: [['approvals']] });
  const rows = budgets.data ?? [];
  const live = rows.filter((row) => row.status === 'approved');
  const fields: FieldDef[] = [
    { name: 'name', label: 'Budget name', required: true },
    { name: 'budgetYear', label: 'Financial year', type: 'number', required: true, step: '1' },
    { name: 'departmentId', label: 'Department', type: 'select', required: true, options: options.departments },
    { name: 'ledgerAccountId', label: 'Expense category', type: 'select', required: true, options: options.expense },
    { name: 'category', label: 'Budget category', type: 'select', required: true, options: [{ value: 'operational', label: 'Operational' }, { value: 'capital', label: 'Capital' }, { value: 'administrative', label: 'Administrative' }] },
    { name: 'amount', label: 'Amount requested', type: 'number', required: true, step: '0.01' },
    { name: 'purpose', label: 'Budget description', type: 'textarea', required: true },
    { name: 'submit', label: 'Submit for approval now (leave unticked to keep it as a draft)', type: 'checkbox', wide: true },
  ];
  const columns: Column<BudgetRecord>[] = [
    { header: 'Budget ID', cell: (row) => <span className="font-semibold text-navy">{row.referenceNumber}</span>, className: 'whitespace-nowrap' },
    { header: 'Name', cell: (row) => row.name },
    { header: 'Year', cell: (row) => row.budgetYear },
    { header: 'Department', cell: (row) => row.department ?? '—' },
    { header: 'Category', cell: (row) => words(row.category) },
    { header: 'Approved', cell: (row) => money(row.amount), className: 'text-right tabular-nums' },
    { header: 'Revised', cell: (row) => money(row.revisedAmount), className: 'text-right tabular-nums' },
    { header: 'Spent', cell: (row) => money(row.spent), className: 'text-right tabular-nums' },
    { header: 'Committed', cell: (row) => money(row.committed), className: 'text-right tabular-nums' },
    { header: 'Available', cell: (row) => <span className={row.available < 0 ? 'font-semibold text-[#b42318]' : ''}>{money(row.available)}</span>, className: 'text-right tabular-nums' },
    { header: 'Status', cell: (row) => <Badge value={row.status} /> },
  ];
  return (
    <section>
      <PageTitle section="Financial management" title="Budgets" description="Available = approved (or revised) amount − actual spend − approved commitments not yet paid. An expense charged to a budget cannot go past what is available, and a closed budget takes no new spending."
        action={can('finance.request') || can('finance.manage') ? <Button onClick={() => setCreating(true)}>New budget</Button> : undefined} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Live budgets" value={live.length} />
        <Stat label="Allocated" value={money(live.reduce((sum, row) => sum + row.allocation, 0))} />
        <Stat label="Spent" value={money(live.reduce((sum, row) => sum + row.spent, 0))} />
        <Stat label="Available" value={money(live.reduce((sum, row) => sum + row.available, 0))} />
      </div>
      <DataTable rows={rows} columns={columns} loading={budgets.isLoading} error={budgets.error} onRowClick={(row) => setOpenId(row.id)}
        search={(row) => `${row.referenceNumber} ${row.name} ${row.department ?? ''} ${row.account ?? ''}`}
        filters={[{ label: 'Status', options: ['draft', 'submitted', 'returned', 'approved', 'rejected', 'closed'].map((value) => ({ value, label: words(value) })), match: (row, value) => row.status === value }]} />
      {creating ? (
        <FormModal wide title="New budget" fields={fields} initial={{ budgetYear: new Date().getFullYear(), category: 'operational', submit: true }} submitLabel="Save"
          onClose={() => setCreating(false)} onSubmit={(body) => create.mutate(body)} pending={create.isPending} error={create.error} />
      ) : null}
      {openId ? <BudgetDetail budget={rows.find((row) => row.id === openId)} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

function BudgetDetail({ budget, onClose }: { budget?: BudgetRecord; onClose: () => void }) {
  const { can } = useAuth();
  const id = budget?.id ?? 0;
  const [action, setAction] = useState<'revise' | 'close' | null>(null);
  const submit = useFarmAction(() => send(`/finance/budgets/${id}/submit`, 'POST'), { extraKeys: [['approvals']] });
  const revise = useFarmAction((body: Record<string, unknown>) => send(`/finance/budgets/${id}/revise`, 'POST', body), { onDone: () => setAction(null) });
  const close = useFarmAction(() => send(`/finance/budgets/${id}/close`, 'POST'), { onDone: () => setAction(null) });
  if (!budget) return null;
  const manage = can('finance.manage');
  return (
    <Modal wide title={`Budget ${budget.referenceNumber}`} onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge value={budget.status} />
          <div className="ml-auto flex flex-wrap gap-2">
            {budget.approvalRequestId ? <Link className="inline-flex h-10 items-center rounded-xl border border-line px-3 text-sm font-semibold text-pine hover:bg-canvas" to={`/approvals/${budget.approvalRequestId}`}>Approval history</Link> : null}
            {budget.status === 'draft' ? <Button onClick={() => submit.mutate(undefined)} disabled={submit.isPending}>Submit for approval</Button> : null}
            {manage && budget.status === 'approved' ? <Button variant="secondary" onClick={() => setAction('revise')}>Revise amount</Button> : null}
            {manage && budget.status === 'approved' ? <Button variant="danger" onClick={() => setAction('close')}>Close budget</Button> : null}
          </div>
        </div>
        {submit.error ? <ErrorText>{submit.error}</ErrorText> : null}
        <div className="grid gap-3 sm:grid-cols-5">
          <Stat label="Approved" value={money(budget.amount)} />
          <Stat label="Revised" value={money(budget.revisedAmount)} />
          <Stat label="Spent" value={money(budget.spent)} />
          <Stat label="Committed" value={money(budget.committed)} hint={budget.pending ? `${money(budget.pending)} awaiting approval` : undefined} />
          <Stat label="Available" value={money(budget.available)} />
        </div>
        <Facts items={[
          ['Budget name', budget.name], ['Financial year', budget.budgetYear], ['Department', budget.department],
          ['Expense category', budget.account], ['Budget category', words(budget.category)], ['Prepared by', budget.preparedBy],
          ['Approved by', budget.approvedBy ?? '—'], ['Approval date', when(budget.approvedAt)], ['Revision reason', budget.revisionReason ?? '—'],
          ['Budget description', budget.purpose],
        ]} />
        <Attachments id={id} path={`/finance/budgets/${id}/documents`} canAdd={manage || can('finance.request')} title="Supporting documents" />
      </div>
      {action === 'revise' ? (
        <FormModal title="Revise budget" onClose={() => setAction(null)} pending={revise.isPending} error={revise.error} submitLabel="Save revision"
          note={`It cannot go below the ${money(budget.spent + budget.committed)} already spent and committed.`}
          initial={{ revisedAmount: budget.allocation }}
          fields={[{ name: 'revisedAmount', label: 'Revised amount', type: 'number', required: true, step: '0.01' }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]}
          onSubmit={(body) => revise.mutate(body)} />
      ) : null}
      {action === 'close' ? (
        <ConfirmDialog danger title="Close budget" confirmLabel="Close budget" message="No new expenses can be charged to a closed budget. Approved expenses can still be paid."
          onConfirm={() => close.mutate(undefined)} onClose={() => setAction(null)} pending={close.isPending} error={close.error} />
      ) : null}
    </Modal>
  );
}
