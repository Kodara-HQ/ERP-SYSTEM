import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, ErrorText, Field, Modal, Tabs, controlClass } from '../components/ui';
import { DataTable, FormModal, PageTitle, StatusBadge, send, useFarmAction, useFarmQuery, type FieldDef } from '../components/FarmKit';

const day = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : '—');
const words = (value: string | null | undefined) => (value ? value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()) : '—');
const cedis = (value: number | null | undefined) => (value == null ? '—' : `GHS ${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const today = () => isoDate(new Date());
const addDays = (days: number) => isoDate(new Date(Date.now() + days * 86_400_000));
const yearAgo = () => { const date = new Date(); date.setFullYear(date.getFullYear() - 1); return isoDate(date); };

interface StaffOption { id: number; employeeNumber: string; firstName: string; lastName: string }
interface Named { id: number; name?: string; title?: string }

function useStaff(enabled: boolean) {
  const staff = useQuery({
    queryKey: ['employees', 'picker'],
    enabled,
    queryFn: () => api<{ data: StaffOption[] }>('/v1/employees?pageSize=200&status=current'),
  });
  return (staff.data?.data ?? []).map((item) => ({ value: item.id, label: `${item.firstName} ${item.lastName} (${item.employeeNumber})` }));
}

function useOrg(enabled: boolean) {
  const load = (path: string) => () => api<{ data: Named[] }>(`/v1/organisation/${path}?pageSize=200`);
  const departments = useQuery({ queryKey: ['org', 'departments'], queryFn: load('departments'), enabled });
  const positions = useQuery({ queryKey: ['org', 'positions'], queryFn: load('positions'), enabled });
  const branches = useQuery({ queryKey: ['org', 'branches'], queryFn: load('branches'), enabled });
  const options = (rows: Named[] | undefined) => (rows ?? []).map((row) => ({ value: row.id, label: String(row.name ?? row.title ?? row.id) }));
  return { departments: options(departments.data?.data), positions: options(positions.data?.data), branches: options(branches.data?.data) };
}

/** A pill row like Zeno's status filter. */
function Chips<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (value: T) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2" role="tablist">
      {options.map(([key, text]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${value === key ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink hover:bg-blue-50'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 rounded-xl border border-line bg-white p-5 shadow-card">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

interface SignIn { employeeId: number; name: string; username: string; temporaryPassword: string }

function SignInCreated({ login, onClose }: { login: SignIn; onClose: () => void }) {
  return (
    <Modal title="Sign-in created" onClose={onClose}>
      <div className="grid gap-3 text-sm">
        <p>{login.name} can now sign in to the employee self-service portal. Give them these details in person. The password is shown only this once, and they must change it when they first sign in.</p>
        <div className="grid gap-2 rounded-xl border border-line bg-canvas p-4">
          <div><span className="text-slate-500">Username</span><div className="font-mono text-base font-semibold">{login.username}</div></div>
          <div><span className="text-slate-500">Temporary password</span><div className="select-all font-mono text-base font-semibold">{login.temporaryPassword}</div></div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => navigator.clipboard?.writeText(`${login.username}\n${login.temporaryPassword}`)}>Copy</Button>
          <Button type="button" onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
}

// ---- Leave ----------------------------------------------------------------------------------------

interface LeaveRow {
  id: number; employeeId: number; employeeNumber: string | null; employeeName: string | null; leaveType: string; leaveTypeCode: string;
  startDate: string; endDate: string; days: number; reason: string; status: string; approvalRequestId: number | null; referenceNumber: string | null;
}
interface LeaveType { code: string; name: string; daysPerYear: number; paid: boolean }
interface Balance { code: string; name: string; entitled: number; used: number; pending: number; available: number }

const leaveFilters: Array<['all' | 'pending' | 'approved' | 'rejected' | 'cancelled', string]> = [
  ['all', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled'],
];

function leaveStatus(status: string) {
  if (status === 'submitted' || status === 'draft') return <StatusBadge value="pending" />;
  return <StatusBadge value={status} />;
}

export function LeavePage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const hrView = can('hr.view');
  const canApply = can('leave.apply') || can('hr.manage');
  const [filter, setFilter] = useState<(typeof leaveFilters)[number][0]>('all');
  const [applying, setApplying] = useState(false);
  const leave = useFarmQuery<LeaveRow[]>(`/hr/leave${filter === 'all' ? '' : `?status=${filter}`}`);
  const window31 = useFarmQuery<LeaveRow[]>(`/hr/leave?status=approved&from=${today()}&to=${addDays(31)}`);
  const balances = useFarmQuery<Balance[]>('/hr/leave/balances', !hrView);

  return (
    <section>
      <PageTitle section="Human resources" title="Leave" description="Balances update when a request is approved, rejected, or cancelled."
        action={canApply ? <Button onClick={() => setApplying(true)}>Apply for leave</Button> : null} />
      {!hrView && balances.data?.length ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {balances.data.map((balance) => (
            <article key={balance.code} className="rounded-xl border border-line bg-white px-4 py-3 shadow-card">
              <div className="text-sm text-slate-500">{balance.name}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{balance.available}</div>
              <div className="text-xs text-slate-500">days left · {balance.used} used · {balance.pending} pending of {balance.entitled}</div>
            </article>
          ))}
        </div>
      ) : null}
      <Chips value={filter} options={leaveFilters} onChange={setFilter} />
      <DataTable rows={leave.data} loading={leave.isLoading} error={leave.error}
        onRowClick={(row) => { if (row.approvalRequestId) navigate(`/approvals/${row.approvalRequestId}`); }}
        search={hrView ? (row) => `${row.employeeName ?? ''} ${row.employeeNumber ?? ''} ${row.leaveType}` : undefined}
        columns={[
          { header: 'Emp ID', cell: (row) => row.employeeNumber ?? '—', className: 'whitespace-nowrap tabular-nums' },
          { header: 'Emp name', cell: (row) => <span className="font-semibold text-ink">{row.employeeName ?? '—'}</span> },
          { header: 'Type', cell: (row) => row.leaveType },
          { header: 'Dates', cell: (row) => `${day(row.startDate)} to ${day(row.endDate)}`, className: 'whitespace-nowrap tabular-nums' },
          { header: 'Days', cell: (row) => row.days, className: 'tabular-nums' },
          { header: 'Status', cell: (row) => leaveStatus(row.status) },
        ]} />
      <Card title="Who is away in the next 31 days">
        {window31.data?.length ? (
          <ul className="divide-y divide-line">
            {window31.data.slice().sort((a, b) => a.startDate.localeCompare(b.startDate)).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><span className="font-semibold text-ink">{row.employeeName}</span> <span className="text-slate-500">· {row.leaveType}</span></span>
                <span className="tabular-nums text-slate-600">{day(row.startDate)} to {day(row.endDate)} · {row.days} day{row.days === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-500">{window31.isLoading ? 'Loading…' : 'No approved leave in this window.'}</p>}
      </Card>
      {applying ? <ApplyLeaveDialog onClose={() => setApplying(false)} /> : null}
    </section>
  );
}

function ApplyLeaveDialog({ onClose }: { onClose: () => void }) {
  const { can } = useAuth();
  const forOthers = can('hr.manage');
  const staff = useStaff(forOthers);
  const types = useFarmQuery<LeaveType[]>('/hr/leave-types');
  const [values, setValues] = useState({ employeeId: '', leaveTypeCode: '', startDate: '', endDate: '', reason: '' });
  const balances = useFarmQuery<Balance[]>(`/hr/leave/balances${values.employeeId ? `?employeeId=${values.employeeId}` : ''}`);
  const chosen = balances.data?.find((item) => item.code === values.leaveTypeCode);
  const apply = useFarmAction((body: Record<string, unknown>) => send('/hr/leave', 'POST', body), { onDone: onClose });
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });

  return (
    <Modal title="Apply for leave" onClose={onClose} wide>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault();
        apply.mutate({
          leaveTypeCode: values.leaveTypeCode, startDate: values.startDate, endDate: values.endDate, reason: values.reason,
          employeeId: values.employeeId ? Number(values.employeeId) : undefined,
        });
      }}>
        <p className="text-sm text-slate-600 sm:col-span-2">The request goes through the leave approval route. Weekends are not counted, and paid leave comes out of the balance for the year it starts in.</p>
        {apply.error ? <div className="sm:col-span-2"><ErrorText>{apply.error}</ErrorText></div> : null}
        {forOthers ? (
          <Field label="Employee">
            <select className={controlClass} value={values.employeeId} onChange={set('employeeId')}>
              <option value="">My own record</option>
              {staff.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label="Leave type *">
          <select className={controlClass} required value={values.leaveTypeCode} onChange={set('leaveTypeCode')}>
            <option value="">Select</option>
            {(types.data ?? []).map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}
          </select>
        </Field>
        <Field label="Start date *"><input className={controlClass} type="date" required value={values.startDate} onChange={set('startDate')} /></Field>
        <Field label="End date *"><input className={controlClass} type="date" required min={values.startDate || undefined} value={values.endDate} onChange={set('endDate')} /></Field>
        <div className="sm:col-span-2">
          <Field label="Reason *"><textarea className={`${controlClass} h-20 py-2`} required minLength={8} value={values.reason} onChange={set('reason')} /></Field>
        </div>
        {chosen ? (
          <div className="rounded-lg border border-line bg-canvas px-3 py-2 text-sm sm:col-span-2">
            <span className="font-semibold text-ink">{chosen.available} days left</span> of {chosen.entitled} {chosen.name.toLowerCase()} this year · {chosen.used} used · {chosen.pending} pending
          </div>
        ) : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={apply.isPending}>{apply.isPending ? 'Sending…' : 'Submit request'}</Button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Recruitment ----------------------------------------------------------------------------------

interface VacancyRow {
  id: number; title: string; positionTitle: string | null; departmentName: string | null; branchName: string | null; openings: number; filled: number;
  justification: string | null; description: string | null; requirements: string | null; salaryMin: number | null; salaryMax: number | null;
  advertisingCost: number; agencyCost: number; cost: number; closingDate: string | null; advertisedOn: string | null; openedOn: string | null;
  closedOn: string | null; requestedOn: string | null; requestedBy: string | null; status: string; approved: boolean; applicants: number;
  approvalRequestId: number | null; referenceNumber: string | null;
}
interface Interview { id: number; scheduledAt: string; mode: string; location: string | null; interviewer: string | null; score: number | null; recommendation: string | null; comments: string | null }
interface Offer { id: number; basicSalary: number | null; startDate: string; expiresOn: string | null; employmentType: string; status: string; notes: string | null }
interface ApplicantRow {
  id: number; vacancyId: number; vacancyTitle: string; vacancyStatus: string; firstName: string; lastName: string; email: string | null; phone: string | null;
  source: string | null; screeningScore: number | null; status: string; notes: string | null; appliedOn: string | null; hiredOn: string | null;
  employeeId: number | null; employeeNumber: string | null; interviews: Interview[]; offers: Offer[];
}
interface MetricRow { id: number; title: string; departmentName: string; openings: number; filled: number; applicants: number; shortlisted: number; cost: number; costPerHire: number | null; timeToHire: number | null; status: string }

const sources = ['Job advert', 'Referral', 'Recruitment agency', 'Walk-in', 'Company website', 'Social media', 'Other'].map((value) => ({ value, label: value }));
const contractTypes = [['permanent', 'Permanent'], ['fixed_term', 'Fixed term'], ['temporary', 'Temporary'], ['casual', 'Casual'], ['intern', 'Internship']].map(([value, text]) => ({ value, label: text }));
const stageLabels: Record<string, string> = {
  applied: 'Applied', screened: 'Screened', shortlisted: 'Shortlisted', interview: 'Interview', offered: 'Offered', hired: 'Hired', rejected: 'Rejected', withdrawn: 'Withdrawn',
};
const inPipeline = (status: string) => ['applied', 'screened', 'shortlisted', 'interview', 'offered'].includes(status);

function requisitionStatus(row: VacancyRow) {
  if (row.approved) return <StatusBadge value="approved" />;
  return <StatusBadge value={row.status} />;
}

function vacancyStatus(row: VacancyRow) {
  if (row.status === 'open' && !row.advertisedOn) return <span className="inline-flex rounded-full bg-[#fdf1d6] px-2 py-0.5 text-xs font-semibold text-[#8a5a00]">Not advertised</span>;
  if (row.status === 'open' && row.closingDate && row.closingDate < today()) return <span className="inline-flex rounded-full bg-[#fbe3e3] px-2 py-0.5 text-xs font-semibold text-[#8d2f2f]">Closing date passed</span>;
  return <StatusBadge value={row.status} />;
}

type RecruitmentDialog =
  | { kind: 'requisition' } | { kind: 'vacancy'; vacancy?: VacancyRow } | { kind: 'applicant' }
  | { kind: 'vacancy-detail'; id: number } | { kind: 'applicant-detail'; id: number };

export function RecruitmentPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const manage = can('hr.manage');
  const [tab, setTab] = useState<'Requisitions' | 'Vacancies' | 'Applicants' | 'Metrics'>('Requisitions');
  const [dialog, setDialog] = useState<RecruitmentDialog | null>(null);
  const [signIn, setSignIn] = useState<SignIn | null>(null);
  const vacancies = useFarmQuery<VacancyRow[]>('/hr/recruitment');
  const applicants = useFarmQuery<ApplicantRow[]>('/hr/recruitment/applicants', manage);
  const metrics = useFarmQuery<MetricRow[]>('/hr/recruitment/metrics', tab === 'Metrics');
  const rows = vacancies.data ?? [];
  const approved = rows.filter((row) => row.approved);
  const open = approved.filter((row) => row.status === 'open');
  const close = () => setDialog(null);

  return (
    <section>
      <PageTitle section="Human resources" title="Recruitment" description="From the manpower request to the employee record, with cost and time to hire."
        action={manage ? (
          <>
            <Button onClick={() => setDialog({ kind: 'requisition' })}>New requisition</Button>
            <Button variant="secondary" onClick={() => setDialog({ kind: 'vacancy' })}>New vacancy</Button>
            <Button variant="secondary" onClick={() => setDialog({ kind: 'applicant' })}>Register applicant</Button>
          </>
        ) : null} />
      <Tabs tabs={(manage ? ['Requisitions', 'Vacancies', 'Applicants', 'Metrics'] : ['Requisitions', 'Vacancies', 'Metrics']) as Array<'Requisitions' | 'Vacancies' | 'Applicants' | 'Metrics'>} value={tab} onChange={setTab} />
      {tab === 'Requisitions' ? (
        <DataTable rows={rows} loading={vacancies.isLoading} error={vacancies.error}
          onRowClick={(row) => { if (row.approvalRequestId) navigate(`/approvals/${row.approvalRequestId}`); }}
          search={(row) => `${row.positionTitle ?? row.title} ${row.departmentName ?? ''} ${row.justification ?? ''}`}
          columns={[
            { header: 'Requested', cell: (row) => <span><span className="tabular-nums">{day(row.requestedOn)}</span><span className="block text-xs text-slate-500">{row.requestedBy ?? ''}</span></span>, className: 'whitespace-nowrap' },
            { header: 'Role', cell: (row) => <span className="font-semibold text-ink">{row.positionTitle ?? row.title}</span> },
            { header: 'Department', cell: (row) => row.departmentName ?? '—' },
            { header: 'Headcount', cell: (row) => row.openings, className: 'tabular-nums' },
            { header: 'Justification', cell: (row) => <span className="line-clamp-2 max-w-md">{row.justification ?? row.description ?? '—'}</span> },
            { header: 'Status', cell: requisitionStatus },
          ]} />
      ) : null}
      {tab === 'Vacancies' ? (
        <DataTable rows={approved} loading={vacancies.isLoading} error={vacancies.error} onRowClick={(row) => setDialog({ kind: 'vacancy-detail', id: row.id })}
          search={(row) => `${row.title} ${row.departmentName ?? ''}`}
          filters={[{ label: 'Status', options: ['open', 'on_hold', 'filled', 'closed'].map((value) => ({ value, label: words(value) })), match: (row, value) => row.status === value }]}
          columns={[
            { header: 'Role', cell: (row) => <span><span className="font-semibold text-ink">{row.title}</span><span className="block text-xs text-slate-500">{row.branchName ?? ''}</span></span> },
            { header: 'Department', cell: (row) => row.departmentName ?? '—' },
            { header: 'Filled', cell: (row) => `${row.filled} of ${row.openings}`, className: 'whitespace-nowrap tabular-nums' },
            { header: 'Applicants', cell: (row) => row.applicants, className: 'tabular-nums' },
            { header: 'Cost', cell: (row) => cedis(row.cost), className: 'whitespace-nowrap tabular-nums' },
            { header: 'Closing', cell: (row) => day(row.closingDate), className: 'whitespace-nowrap tabular-nums' },
            { header: 'Status', cell: vacancyStatus },
          ]} />
      ) : null}
      {tab === 'Applicants' && manage ? (
        <DataTable rows={applicants.data} loading={applicants.isLoading} error={applicants.error} onRowClick={(row) => setDialog({ kind: 'applicant-detail', id: row.id })}
          search={(row) => `${row.firstName} ${row.lastName} ${row.email ?? ''} ${row.vacancyTitle}`}
          filters={[
            { label: 'Stage', options: Object.entries(stageLabels).map(([value, text]) => ({ value, label: text })), match: (row, value) => row.status === value },
            { label: 'Vacancy', options: approved.map((row) => ({ value: String(row.id), label: row.title })), match: (row, value) => String(row.vacancyId) === value },
          ]}
          columns={[
            { header: 'Candidate', cell: (row) => <span><span className="font-semibold text-ink">{row.firstName} {row.lastName}</span><span className="block text-xs text-slate-500">{row.email ?? row.phone ?? ''}</span></span> },
            { header: 'Vacancy', cell: (row) => row.vacancyTitle },
            { header: 'Source', cell: (row) => row.source ?? '—' },
            { header: 'Score', cell: (row) => (row.screeningScore == null ? '—' : row.screeningScore), className: 'tabular-nums' },
            { header: 'Applied', cell: (row) => day(row.appliedOn), className: 'whitespace-nowrap tabular-nums' },
            { header: 'Stage', cell: (row) => <StatusBadge value={row.status} /> },
          ]} />
      ) : null}
      {tab === 'Metrics' ? (
        <DataTable rows={metrics.data} loading={metrics.isLoading} error={metrics.error}
          columns={[
            { header: 'Vacancy', cell: (row) => <span className="font-semibold text-ink">{row.title}</span> },
            { header: 'Department', cell: (row) => row.departmentName },
            { header: 'Applicants', cell: (row) => row.applicants, className: 'tabular-nums' },
            { header: 'Shortlisted', cell: (row) => row.shortlisted, className: 'tabular-nums' },
            { header: 'Hired', cell: (row) => `${row.filled} of ${row.openings}`, className: 'whitespace-nowrap tabular-nums' },
            { header: 'Cost', cell: (row) => cedis(row.cost), className: 'whitespace-nowrap tabular-nums' },
            { header: 'Cost per hire', cell: (row) => cedis(row.costPerHire), className: 'whitespace-nowrap tabular-nums' },
            { header: 'Days to hire', cell: (row) => row.timeToHire ?? '—', className: 'tabular-nums' },
            { header: 'Status', cell: (row) => <StatusBadge value={row.status} /> },
          ]} />
      ) : null}

      {dialog?.kind === 'requisition' ? <RequisitionDialog onClose={close} /> : null}
      {dialog?.kind === 'vacancy' ? <AdvertiseDialog vacancies={approved.filter((row) => row.status === 'open' || row.status === 'on_hold')} vacancy={dialog.vacancy} onClose={close} /> : null}
      {dialog?.kind === 'applicant' ? <RegisterApplicantDialog vacancies={open} onClose={close} /> : null}
      {dialog?.kind === 'vacancy-detail' && rows.find((row) => row.id === dialog.id) ? (
        <VacancyDetail vacancy={rows.find((row) => row.id === dialog.id)!} applicants={(applicants.data ?? []).filter((row) => row.vacancyId === dialog.id)}
          manage={manage} onClose={close} onAdvertise={(vacancy) => setDialog({ kind: 'vacancy', vacancy })} onApplicant={(id) => setDialog({ kind: 'applicant-detail', id })} />
      ) : null}
      {dialog?.kind === 'applicant-detail' && applicants.data?.find((row) => row.id === dialog.id) ? (
        <ApplicantDetail applicant={applicants.data.find((row) => row.id === dialog.id)!} onClose={close}
          onHired={(result) => { close(); if (result.login) setSignIn(result.login); else navigate(`/employees/${result.employeeId}`); }} />
      ) : null}
      {signIn ? <SignInCreated login={signIn} onClose={() => { const id = signIn.employeeId; setSignIn(null); navigate(`/employees/${id}`); }} /> : null}
    </section>
  );
}

function RequisitionDialog({ onClose }: { onClose: () => void }) {
  const org = useOrg(true);
  const create = useFarmAction((body: Record<string, unknown>) => send('/hr/recruitment/requisitions', 'POST', body), { onDone: onClose });
  const fields: FieldDef[] = [
    { name: 'departmentId', label: 'Department', type: 'select', required: true, options: org.departments },
    { name: 'positionId', label: 'Job title', type: 'select', required: true, options: org.positions },
    { name: 'branchId', label: 'Location', type: 'select', required: true, options: org.branches },
    { name: 'headcount', label: 'Headcount', type: 'number', required: true, step: '1' },
    { name: 'justification', label: 'Justification', type: 'textarea', required: true, help: 'Why the role is needed: workload, a replacement, a new line of work.' },
  ];
  return (
    <FormModal wide title="Manpower requisition" fields={fields} initial={{ headcount: 1 }} submitLabel="Submit for approval"
      note="The request goes through the recruitment approval route. Once it is approved you can advertise it as a vacancy."
      pending={create.isPending} error={create.error} onClose={onClose} onSubmit={(body) => create.mutate(body)} />
  );
}

function AdvertiseDialog({ vacancies, vacancy, onClose }: { vacancies: VacancyRow[]; vacancy?: VacancyRow; onClose: () => void }) {
  const [chosen, setChosen] = useState(vacancy ? String(vacancy.id) : '');
  const target = vacancy ?? vacancies.find((row) => String(row.id) === chosen);
  const advertise = useFarmAction((input: { id: number; body: Record<string, unknown> }) => send(`/hr/recruitment/vacancies/${input.id}/advertise`, 'POST', input.body), { onDone: onClose });
  const fields: FieldDef[] = [
    { name: 'title', label: 'Advert title', required: true, wide: true },
    { name: 'description', label: 'Job description', type: 'textarea', required: true },
    { name: 'requirements', label: 'Requirements', type: 'textarea', required: true },
    { name: 'salaryMin', label: 'Salary from (GHS)', type: 'number' },
    { name: 'salaryMax', label: 'Salary to (GHS)', type: 'number' },
    { name: 'closingDate', label: 'Closing date', type: 'date' },
    { name: 'advertisingCost', label: 'Advertising cost (GHS)', type: 'number' },
    { name: 'agencyCost', label: 'Agency cost (GHS)', type: 'number' },
  ];
  if (!target) {
    return (
      <Modal title="New vacancy" onClose={onClose}>
        <div className="grid gap-3 text-sm">
          {vacancies.length ? (
            <>
              <p>A vacancy is advertised from an approved requisition. Pick the one to advertise.</p>
              <Field label="Approved requisition">
                <select className={controlClass} value={chosen} onChange={(event) => setChosen(event.target.value)}>
                  <option value="">Select</option>
                  {vacancies.map((row) => <option key={row.id} value={row.id}>{row.positionTitle ?? row.title} · {row.departmentName} · {row.openings} needed{row.advertisedOn ? ' (advertised)' : ''}</option>)}
                </select>
              </Field>
            </>
          ) : <p>There is no approved requisition to advertise yet. Raise a requisition first; once the approval route approves it, it appears here.</p>}
          <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onClose}>Close</Button></div>
        </div>
      </Modal>
    );
  }
  return (
    <FormModal key={target.id} wide title={target.advertisedOn ? 'Edit vacancy advert' : 'New vacancy'} fields={fields} submitLabel={target.advertisedOn ? 'Save advert' : 'Advertise vacancy'}
      note={`${target.positionTitle ?? target.title} · ${target.departmentName ?? ''} · ${target.openings} to fill${target.justification ? `. Requested because: ${target.justification}` : ''}`}
      initial={{
        title: target.title, description: target.advertisedOn ? target.description : '', requirements: target.requirements ?? '',
        salaryMin: target.salaryMin ?? '', salaryMax: target.salaryMax ?? '', closingDate: target.closingDate ?? addDays(21),
        advertisingCost: target.advertisingCost || '', agencyCost: target.agencyCost || '',
      }}
      pending={advertise.isPending} error={advertise.error} onClose={onClose}
      onSubmit={(body) => advertise.mutate({ id: target.id, body: { ...body, advertisingCost: body.advertisingCost ?? 0, agencyCost: body.agencyCost ?? 0 } })} />
  );
}

function RegisterApplicantDialog({ vacancies, onClose, vacancyId }: { vacancies: VacancyRow[]; onClose: () => void; vacancyId?: number }) {
  const register = useFarmAction((body: Record<string, unknown>) => send('/hr/recruitment/applicants', 'POST', body), { onDone: onClose });
  if (!vacancies.length) {
    return (
      <Modal title="Register applicant" onClose={onClose}>
        <div className="grid gap-3 text-sm">
          <p>Applicants are registered against an open vacancy, and none is open right now.</p>
          <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onClose}>Close</Button></div>
        </div>
      </Modal>
    );
  }
  const fields: FieldDef[] = [
    { name: 'vacancyId', label: 'Vacancy', type: 'select', required: true, wide: true, options: vacancies.map((row) => ({ value: row.id, label: `${row.title} · ${row.departmentName ?? ''}` })) },
    { name: 'firstName', label: 'First name', required: true },
    { name: 'lastName', label: 'Last name', required: true },
    { name: 'email', label: 'Email' },
    { name: 'phone', label: 'Phone' },
    { name: 'source', label: 'Source', type: 'select', options: sources },
    { name: 'screeningScore', label: 'Screening score (0 to 100)', type: 'number' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ];
  return (
    <FormModal wide title="Register applicant" fields={fields} initial={{ vacancyId: vacancyId ?? (vacancies.length === 1 ? vacancies[0]!.id : '') }} submitLabel="Register applicant"
      note="A screening score marks the applicant as screened. An email is needed if they may later get a sign-in."
      pending={register.isPending} error={register.error} onClose={onClose} onSubmit={(body) => register.mutate(body)} />
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words font-semibold text-ink">{children || '—'}</dd></div>;
}

function VacancyDetail({ vacancy, applicants, manage, onClose, onAdvertise, onApplicant }: {
  vacancy: VacancyRow; applicants: ApplicantRow[]; manage: boolean; onClose: () => void; onAdvertise: (vacancy: VacancyRow) => void; onApplicant: (id: number) => void;
}) {
  const [registering, setRegistering] = useState(false);
  const status = useFarmAction((next: string) => send(`/hr/recruitment/vacancies/${vacancy.id}/status`, 'POST', { status: next }));
  const changeable = vacancy.status === 'open' || vacancy.status === 'on_hold';
  if (registering) return <RegisterApplicantDialog vacancies={[vacancy]} vacancyId={vacancy.id} onClose={() => setRegistering(false)} />;
  return (
    <Modal title={vacancy.title} onClose={onClose} wide>
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">{vacancyStatus(vacancy)}<span className="text-slate-500">{vacancy.referenceNumber ?? ''}</span></div>
        {status.error ? <ErrorText>{status.error}</ErrorText> : null}
        <dl className="grid gap-3 sm:grid-cols-3">
          <Fact label="Department">{vacancy.departmentName}</Fact>
          <Fact label="Location">{vacancy.branchName}</Fact>
          <Fact label="Filled">{`${vacancy.filled} of ${vacancy.openings}`}</Fact>
          <Fact label="Salary range">{vacancy.salaryMin != null || vacancy.salaryMax != null ? `${cedis(vacancy.salaryMin)} to ${cedis(vacancy.salaryMax)}` : ''}</Fact>
          <Fact label="Advertised">{vacancy.advertisedOn ? day(vacancy.advertisedOn) : 'Not yet'}</Fact>
          <Fact label="Closing date">{vacancy.closingDate ? day(vacancy.closingDate) : ''}</Fact>
          <Fact label="Advertising cost">{cedis(vacancy.advertisingCost)}</Fact>
          <Fact label="Agency cost">{cedis(vacancy.agencyCost)}</Fact>
          <Fact label="Requested by">{vacancy.requestedBy ? `${vacancy.requestedBy}, ${day(vacancy.requestedOn)}` : ''}</Fact>
        </dl>
        {vacancy.justification ? <div><div className="text-xs text-slate-500">Justification</div><p className="whitespace-pre-line">{vacancy.justification}</p></div> : null}
        {vacancy.advertisedOn && vacancy.description ? <div><div className="text-xs text-slate-500">Job description</div><p className="whitespace-pre-line">{vacancy.description}</p></div> : null}
        {vacancy.requirements ? <div><div className="text-xs text-slate-500">Requirements</div><p className="whitespace-pre-line">{vacancy.requirements}</p></div> : null}
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Applicants ({applicants.length})</div>
          {applicants.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {applicants.map((row) => (
                <li key={row.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-canvas" onClick={() => onApplicant(row.id)}>
                    <span className="font-semibold text-ink">{row.firstName} {row.lastName}</span>
                    <StatusBadge value={row.status} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-slate-500">No applicants yet.</p>}
        </div>
        {manage ? (
          <div className="flex flex-wrap justify-end gap-2">
            {changeable ? <Button variant="secondary" onClick={() => onAdvertise(vacancy)}>{vacancy.advertisedOn ? 'Edit advert' : 'Advertise'}</Button> : null}
            {vacancy.status === 'open' ? <Button variant="secondary" onClick={() => setRegistering(true)}>Register applicant</Button> : null}
            {vacancy.status === 'open' ? <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutate('on_hold')}>Put on hold</Button> : null}
            {vacancy.status === 'on_hold' ? <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutate('open')}>Reopen</Button> : null}
            {changeable ? <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutate('closed')}>Close vacancy</Button> : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

type ApplicantStep = null | 'interview' | { result: number } | 'offer' | { accept: number } | 'reject';

function ApplicantDetail({ applicant, onClose, onHired }: { applicant: ApplicantRow; onClose: () => void; onHired: (result: { employeeId: number; login: SignIn | null }) => void }) {
  const [step, setStep] = useState<ApplicantStep>(null);
  const staff = useStaff(step === 'interview');
  const name = `${applicant.firstName} ${applicant.lastName}`;
  const base = `/hr/recruitment/applicants/${applicant.id}`;
  const status = useFarmAction((body: Record<string, unknown>) => send(`${base}/status`, 'POST', body), { onDone: () => setStep(null) });
  const interview = useFarmAction((body: Record<string, unknown>) => send(`${base}/interviews`, 'POST', body), { onDone: () => setStep(null) });
  const result = useFarmAction((input: { id: number; body: Record<string, unknown> }) => send(`/hr/recruitment/interviews/${input.id}/result`, 'POST', input.body), { onDone: () => setStep(null) });
  const offer = useFarmAction((body: Record<string, unknown>) => send(`${base}/offers`, 'POST', body), { onDone: () => setStep(null) });
  const decide = useFarmAction(async (input: { id: number; body: Record<string, unknown> }) => {
    const response = await send(`/hr/recruitment/offers/${input.id}/decision`, 'POST', input.body) as { data: { employeeId?: number; login?: { username: string; temporaryPassword: string } | null } };
    if (response.data.employeeId) {
      onHired({ employeeId: response.data.employeeId, login: response.data.login ? { ...response.data.login, employeeId: response.data.employeeId, name } : null });
    } else setStep(null);
  });
  const sentOffer = applicant.offers.find((item) => item.status === 'sent');
  const active = inPipeline(applicant.status);

  if (step === 'interview') {
    return (
      <FormModal wide title={`Schedule interview: ${name}`} submitLabel="Schedule interview" pending={interview.isPending} error={interview.error} onClose={() => setStep(null)}
        fields={[
          { name: 'scheduledAt', label: 'Date and time', type: 'datetime-local', required: true },
          { name: 'mode', label: 'Mode', type: 'select', required: true, options: [{ value: 'in_person', label: 'In person' }, { value: 'phone', label: 'Phone' }, { value: 'video', label: 'Video call' }] },
          { name: 'location', label: 'Location or link' },
          { name: 'interviewerEmployeeId', label: 'Interviewer', type: 'select', options: staff },
        ]}
        initial={{ mode: 'in_person', scheduledAt: `${addDays(3)}T10:00` }}
        onSubmit={(body) => interview.mutate(body)} />
    );
  }
  if (step && typeof step === 'object' && 'result' in step) {
    return (
      <FormModal title={`Interview result: ${name}`} submitLabel="Save result" pending={result.isPending} error={result.error} onClose={() => setStep(null)}
        fields={[
          { name: 'score', label: 'Score (0 to 100)', type: 'number' },
          { name: 'recommendation', label: 'Recommendation', type: 'select', required: true, options: [{ value: 'hire', label: 'Hire' }, { value: 'consider', label: 'Consider' }, { value: 'reject', label: 'Do not hire' }] },
          { name: 'comments', label: 'Comments', type: 'textarea' },
        ]}
        onSubmit={(body) => result.mutate({ id: step.result, body })} />
    );
  }
  if (step === 'offer') {
    return (
      <FormModal wide title={`Job offer: ${name}`} submitLabel="Record offer" pending={offer.isPending} error={offer.error} onClose={() => setStep(null)}
        note="Record the offer once it has gone to the candidate. When they accept, the employee record is created on probation."
        fields={[
          { name: 'basicSalary', label: 'Basic salary (GHS a month)', type: 'number', required: true },
          { name: 'employmentType', label: 'Employment type', type: 'select', required: true, options: contractTypes },
          { name: 'startDate', label: 'Start date', type: 'date', required: true },
          { name: 'expiresOn', label: 'Offer expires', type: 'date' },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initial={{ employmentType: 'permanent', startDate: addDays(14), expiresOn: addDays(7) }}
        onSubmit={(body) => offer.mutate(body)} />
    );
  }
  if (step && typeof step === 'object' && 'accept' in step) {
    return (
      <FormModal title={`Offer accepted: ${name}`} submitLabel="Create employee record" pending={decide.isPending} error={decide.error} onClose={() => setStep(null)}
        note="This creates the employee record on probation in the vacancy's department, job title and location. The offer salary is recorded only if you can set salaries; otherwise payroll adds it."
        fields={[{ name: 'createLogin', label: 'Create a sign-in and show the temporary password once', type: 'checkbox' }]}
        onSubmit={(body) => decide.mutate({ id: step.accept, body: { decision: 'accepted', createLogin: Boolean(body.createLogin) } })} />
    );
  }
  if (step === 'reject') {
    return (
      <FormModal title={`Reject ${name}`} submitLabel="Reject applicant" pending={status.isPending} error={status.error} onClose={() => setStep(null)}
        fields={[{ name: 'notes', label: 'Reason', type: 'textarea', required: true }]}
        onSubmit={(body) => status.mutate({ status: 'rejected', notes: body.notes })} />
    );
  }

  return (
    <Modal title={name} onClose={onClose} wide>
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge value={applicant.status} /><span className="text-slate-500">{applicant.vacancyTitle}</span></div>
        {status.error || decide.error ? <ErrorText>{status.error || decide.error}</ErrorText> : null}
        <dl className="grid gap-3 sm:grid-cols-3">
          <Fact label="Email">{applicant.email}</Fact>
          <Fact label="Phone">{applicant.phone}</Fact>
          <Fact label="Source">{applicant.source}</Fact>
          <Fact label="Screening score">{applicant.screeningScore == null ? '' : String(applicant.screeningScore)}</Fact>
          <Fact label="Applied">{day(applicant.appliedOn)}</Fact>
          <Fact label="Employee">{applicant.employeeNumber ?? ''}</Fact>
        </dl>
        {applicant.notes ? <div><div className="text-xs text-slate-500">Notes</div><p className="whitespace-pre-line">{applicant.notes}</p></div> : null}
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Interviews</div>
          {applicant.interviews.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {applicant.interviews.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-semibold text-ink tabular-nums">{item.scheduledAt.slice(0, 16).replace('T', ' ')}</span>
                    <span className="text-slate-500"> · {words(item.mode)}{item.location ? ` · ${item.location}` : ''}{item.interviewer ? ` · ${item.interviewer}` : ''}</span>
                    {item.recommendation ? <span className="block text-xs text-slate-600">{item.score != null ? `Score ${item.score} · ` : ''}{item.recommendation === 'reject' ? 'Do not hire' : words(item.recommendation)}{item.comments ? ` · ${item.comments}` : ''}</span> : null}
                  </span>
                  {active && !item.recommendation ? <Button variant="secondary" onClick={() => setStep({ result: item.id })}>Record result</Button> : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-slate-500">No interview scheduled.</p>}
        </div>
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Offers</div>
          {applicant.offers.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {applicant.offers.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-semibold text-ink">{item.basicSalary != null ? `${cedis(item.basicSalary)} a month` : 'Salary hidden'}</span>
                    <span className="text-slate-500"> · {words(item.employmentType)} · starts {day(item.startDate)}{item.expiresOn ? ` · expires ${day(item.expiresOn)}` : ''}</span>
                  </span>
                  {item.status === 'sent' ? (
                    <span className="flex gap-2">
                      <Button onClick={() => setStep({ accept: item.id })}>Accepted</Button>
                      <Button variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, body: { decision: 'declined' } })}>Declined</Button>
                      <Button variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, body: { decision: 'withdrawn' } })}>Withdraw</Button>
                    </span>
                  ) : <StatusBadge value={item.status} />}
                </li>
              ))}
            </ul>
          ) : <p className="text-slate-500">No offer made.</p>}
        </div>
        {active ? (
          <div className="flex flex-wrap justify-end gap-2">
            {applicant.status === 'applied' ? <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutate({ status: 'screened' })}>Mark screened</Button> : null}
            {['applied', 'screened'].includes(applicant.status) ? <Button variant="secondary" disabled={status.isPending} onClick={() => status.mutate({ status: 'shortlisted' })}>Shortlist</Button> : null}
            <Button variant="secondary" onClick={() => setStep('interview')}>Schedule interview</Button>
            {!sentOffer && applicant.vacancyStatus === 'open' ? <Button variant="secondary" onClick={() => setStep('offer')}>Make offer</Button> : null}
            <Button variant="secondary" onClick={() => setStep('reject')}>Reject</Button>
          </div>
        ) : null}
        {applicant.employeeId ? <div className="flex justify-end"><a className="font-semibold text-pine" href={`/employees/${applicant.employeeId}`}>Open employee record</a></div> : null}
      </div>
    </Modal>
  );
}

// ---- Reports and analytics ------------------------------------------------------------------------

interface ReportResult { name: string; title: string; columns: Array<{ key: string; label: string }>; rows: Array<Record<string, string | number | null>> }

export function HrReportsPage() {
  const catalog = useFarmQuery<Array<{ name: string; title: string }>>('/hr/analytics');
  const org = useOrg(true);
  const [draft, setDraft] = useState({ name: 'employees', departmentId: '', from: yearAgo(), to: today() });
  const [applied, setApplied] = useState(draft);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (applied.departmentId) params.set('departmentId', applied.departmentId);
    if (applied.from) params.set('from', applied.from);
    if (applied.to) params.set('to', applied.to);
    return params.toString();
  }, [applied]);
  const report = useFarmQuery<ReportResult>(`/hr/analytics/${applied.name}${query ? `?${query}` : ''}`);
  const download = (format: 'xlsx' | 'pdf') => `/api/v1/hr/analytics/${applied.name}?${query ? `${query}&` : ''}format=${format}`;
  const linkClass = 'inline-flex h-10 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-blue-50';
  const set = (name: keyof typeof draft) => (event: { target: { value: string } }) => setDraft({ ...draft, [name]: event.target.value });
  const choose = (event: { target: { value: string } }) => { const next = { ...draft, name: event.target.value }; setDraft(next); setApplied(next); };
  const narrow = controlClass.replace('w-full', 'w-auto');

  return (
    <section>
      <PageTitle section="Human resources" title="Reports and analytics" description="Pick a report, filter it, then download the same figures for Excel or as a PDF."
        action={<><a className={linkClass} href={download('xlsx')}>Excel</a><a className={linkClass} href={download('pdf')}>PDF</a></>} />
      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setApplied(draft); }}>
        <Field label="Report">
          <select className={`${narrow} min-w-[16rem]`} value={draft.name} onChange={choose}>
            {(catalog.data ?? [{ name: 'employees', title: 'Employee master list' }]).map((item) => <option key={item.name} value={item.name}>{item.title}</option>)}
          </select>
        </Field>
        <Field label="Department">
          <select className={`${narrow} min-w-[14rem]`} value={draft.departmentId} onChange={set('departmentId')}>
            <option value="">All departments</option>
            {org.departments.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </Field>
        <Field label="From"><input className={narrow} type="date" value={draft.from} max={draft.to || undefined} onChange={set('from')} /></Field>
        <Field label="To"><input className={narrow} type="date" value={draft.to} min={draft.from || undefined} onChange={set('to')} /></Field>
        <Button type="submit">Apply</Button>
      </form>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold text-ink">{report.data?.title ?? catalog.data?.find((item) => item.name === applied.name)?.title ?? 'Report'}</h2>
        <span className="text-sm text-slate-500">{report.data ? `${report.data.rows.length} rows` : ''}</span>
      </div>
      <ReportTable report={report.data} loading={report.isLoading} error={report.error} />
    </section>
  );
}

function ReportTable({ report, loading, error }: { report?: ReportResult; loading: boolean; error: unknown }) {
  if (error) return <ErrorText>{error instanceof Error ? error.message : 'The report could not be loaded.'}</ErrorText>;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
            <tr>{(report?.columns ?? []).map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2.5 font-semibold">{column.label}</th>)}</tr>
          </thead>
          <tbody>
            {(report?.rows ?? []).map((row, index) => (
              <tr key={index} className="border-t border-line">
                {report!.columns.map((column) => {
                  const value = row[column.key];
                  return <td key={column.key} className={`px-3 py-2.5 ${typeof value === 'number' ? 'tabular-nums' : ''}`}>{value == null || value === '' ? '—' : typeof value === 'number' ? value.toLocaleString() : value}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loading ? <div className="px-4 py-8 text-center text-sm text-slate-500">Loading…</div> : null}
      {!loading && report && report.rows.length === 0 ? <div className="px-4 py-8 text-center text-sm text-slate-500">Nothing for these filters.</div> : null}
    </div>
  );
}
