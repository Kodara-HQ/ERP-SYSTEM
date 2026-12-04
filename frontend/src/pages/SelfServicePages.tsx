import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { Badge, Button, Empty, ErrorText, PageHeader, Panel, Stat, Table } from '../components/ui';

interface Payslip {
  id: number;
  payrollReference: string;
  periodYear: number;
  periodMonth: number;
  period: string;
  employeeNumber: string;
  employeeName: string;
  department: string | null;
  companyName: string;
  currency: string;
  paid: boolean;
  paymentDate: string | null;
  paymentReference: string | null;
  basicSalary: number;
  allowances: number;
  grossPay: number;
  employeeSsnit: number;
  employerSsnit: number;
  ssnitTier1: number;
  ssnitTier2: number;
  chargeableIncome: number;
  paye: number;
  deductions: number;
  netPay: number;
  statutoryScheme: string | null;
}

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-GH', { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function problem(error: unknown) {
  return error instanceof ApiError ? error.message : 'This could not be loaded.';
}

export function MyPayslipsPage() {
  const [selected, setSelected] = useState<number | null>(null);
  const list = useQuery({ queryKey: ['my-payslips'], queryFn: () => api<{ data: Payslip[] }>('/v1/payroll/my/payslips') });
  const slips = list.data?.data ?? [];
  const slip = slips.find((row) => row.id === selected) ?? slips[0] ?? null;

  return (
    <section>
      <div className="no-print">
        <PageHeader title="My payslips" description="Your salary for each month once the CEO has approved the payroll. Print a payslip for your records or a bank." />
      </div>
      {list.error ? <ErrorText>{problem(list.error)}</ErrorText> : null}
      {list.isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-slate-100" /> : null}
      {!list.isLoading && !list.error && slips.length === 0 ? <Empty>No approved payslips yet.</Empty> : null}
      {slip ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="no-print">
            <Panel title="Months">
              <Table
                columns={['Month', 'Net pay', 'Status']}
                rows={slips.map((row) => [
                  <span key="p" className={row.id === slip.id ? 'font-semibold text-navy' : ''}>{row.period}</span>,
                  <span key="n" className="tabular-nums">{money(row.netPay, row.currency)}</span>,
                  <Badge key="s" tone={row.paid ? 'good' : 'waiting'}>{row.paid ? 'Paid' : 'Approved'}</Badge>,
                ])}
                onRow={(index) => setSelected(slips[index].id)}
              />
            </Panel>
          </div>
          <PayslipView slip={slip} />
        </div>
      ) : null}
    </section>
  );
}

function PayslipView({ slip }: { slip: Payslip }) {
  const m = (value: number) => money(value, slip.currency);
  const ghana = slip.statutoryScheme === 'GH';
  const earnings: Array<[string, number]> = [['Basic salary', slip.basicSalary], ['Allowances', slip.allowances]];
  const deductions: Array<[string, number]> = [
    ...(ghana ? [['SSNIT (5.5% of basic)', slip.employeeSsnit] as [string, number], ['PAYE income tax', slip.paye] as [string, number]] : []),
    ['Other deductions', slip.deductions],
  ];
  const totalDeductions = deductions.reduce((sum, [, value]) => sum + value, 0);
  return (
    <Panel className="print-area">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-olive">Payslip · {slip.period}</div>
          <h2 className="mt-1 text-xl font-semibold text-navy">{slip.companyName}</h2>
          <p className="text-sm text-slate-600">{slip.employeeName} · {slip.employeeNumber}{slip.department ? ` · ${slip.department}` : ''}</p>
        </div>
        <Button variant="secondary" small className="no-print" type="button" onClick={() => window.print()}><Printer size={15} /> Print</Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Gross pay" value={m(slip.grossPay)} />
        <Stat label="Deductions" value={m(totalDeductions)} />
        <Stat label="Net pay" value={m(slip.netPay)} hint={slip.paid ? `Paid ${slip.paymentDate ?? ''}` : 'Approved, not yet paid'} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <FigureList title="Earnings" rows={earnings} total={['Gross pay', slip.grossPay]} format={m} />
        <FigureList title="Deductions" rows={deductions} total={['Total deductions', totalDeductions]} format={m} />
      </div>
      {ghana ? (
        <div className="mt-4 rounded-xl bg-canvas px-4 py-3 text-xs text-slate-600">
          Taxable income after SSNIT: <span className="font-semibold text-ink">{m(slip.chargeableIncome)}</span>.
          {' '}Your employer also pays SSNIT of {m(slip.employerSsnit)} for you, which is not taken from your pay
          (Tier 1 total {m(slip.ssnitTier1)}, Tier 2 {m(slip.ssnitTier2)}).
        </div>
      ) : null}
      <p className="mt-3 text-xs text-slate-500">Payroll {slip.payrollReference}{slip.paymentReference ? ` · Payment ${slip.paymentReference}` : ''}</p>
    </Panel>
  );
}

function FigureList({ title, rows, total, format }: { title: string; rows: Array<[string, number]>; total: [string, number]; format: (value: number) => string }) {
  return (
    <div>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-olive">{title}</h3>
      <dl className="text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-line/60 py-1.5">
            <dt className="text-slate-600">{label}</dt>
            <dd className="tabular-nums">{format(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 py-1.5 font-semibold text-navy">
          <dt>{total[0]}</dt>
          <dd className="tabular-nums">{format(total[1])}</dd>
        </div>
      </dl>
    </div>
  );
}

interface OwnEmployee {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  workEmail: string | null;
  personalEmail?: string | null;
  phone: string | null;
  employmentStatus: string;
  employmentType?: string | null;
  hireDate?: string | null;
  departmentName: string | null;
  positionTitle: string | null;
  branchName: string | null;
  reportingLines?: Array<{ id: number; managerName: string; isPrimary: boolean; endDate: string | null }>;
}

export function MyProfilePage() {
  const profile = useQuery({ queryKey: ['my-employee'], queryFn: () => api<{ data: OwnEmployee }>('/v1/employees/me') });
  const person = profile.data?.data;
  const manager = person?.reportingLines?.find((line) => line.isPrimary && !line.endDate)?.managerName ?? null;
  const field = (label: string, value: string | null | undefined) => (
    <div key={label} className="border-b border-line/60 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-olive">{label}</div>
      <div className="mt-0.5 text-sm text-ink">{value || '—'}</div>
    </div>
  );
  return (
    <section>
      <PageHeader title="My profile" description="Your employee record as Human Resources holds it. Ask HR to correct anything that is wrong." />
      {profile.error ? <ErrorText>{problem(profile.error)}</ErrorText> : null}
      {profile.isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-slate-100" /> : null}
      {person ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Job">
            {field('Name', `${person.firstName} ${person.lastName}`)}
            {field('Employee number', person.employeeNumber)}
            {field('Position', person.positionTitle)}
            {field('Department', person.departmentName)}
            {field('Branch', person.branchName)}
            {field('Reports to', manager)}
            <div className="py-2"><Badge value={person.employmentStatus} /></div>
          </Panel>
          <Panel title="Contact">
            {field('Work email', person.workEmail)}
            {field('Personal email', person.personalEmail ?? null)}
            {field('Phone', person.phone)}
            {field('Started', person.hireDate ? String(person.hireDate).slice(0, 10) : null)}
            {field('Employment type', person.employmentType ? person.employmentType.replaceAll('_', ' ') : null)}
          </Panel>
        </div>
      ) : null}
    </section>
  );
}
