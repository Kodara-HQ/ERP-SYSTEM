import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, controlClass, Empty, ErrorText, Field, Modal, PageHeader, Tabs } from '../components/ui';
import { Attachments, FormModal, readBase64, send, useFarmAction, useFarmQuery, type FieldDef } from '../components/FarmKit';
import { EmployeeImport } from '../components/EmployeeImport';

interface EmployeeRow {
  id: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  workEmail: string | null;
  hireDate: string | null;
  employmentStatus: string;
  confidentialityLevel: string;
  departmentName: string | null;
  positionTitle: string | null;
  branchName: string | null;
  monthlySalary?: number | null;
}

interface Option { id: number; name?: string; title?: string; code: string }

const day = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : '—');
const words = (value: string | null | undefined) => (value ? value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()) : '—');

function useOptions(enabled = true) {
  const branches = useQuery({ queryKey: ['branch-options'], enabled, queryFn: () => api<{ data: Option[] }>('/v1/organisation/branches?pageSize=200') });
  const departments = useQuery({ queryKey: ['department-options'], enabled, queryFn: () => api<{ data: Option[] }>('/v1/organisation/departments?pageSize=200') });
  const positions = useQuery({ queryKey: ['position-options'], enabled, queryFn: () => api<{ data: Array<Option & { title: string; departmentId: number | null }> }>('/v1/organisation/positions?pageSize=200') });
  return { branches, departments, positions };
}

export function EmployeesPage() {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const [draft, setDraft] = useState(params.get('search') ?? '');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('current');
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const navigate = useNavigate();
  const seesSalary = can('payroll.manage') || can('payroll.view') || can('payroll.verify');
  const employees = useQuery({
    queryKey: ['employees', search, departmentId, status],
    queryFn: () => api<{ data: EmployeeRow[]; meta: { total: number } }>(
      `/v1/employees?pageSize=200&status=${status}&search=${encodeURIComponent(search)}${departmentId ? `&departmentId=${departmentId}` : ''}`,
    ),
  });
  const { branches, departments, positions } = useOptions();
  const form = useForm<Record<string, string>>();
  const create = useMutation({
    mutationFn: (values: Record<string, string>) => api('/v1/employees', {
      method: 'POST',
      body: JSON.stringify({
        firstName: values.firstName,
        lastName: values.lastName,
        workEmail: values.workEmail || null,
        phone: values.phone || null,
        employmentType: values.employmentType,
        employmentStatus: values.employmentStatus || 'active',
        confidentialityLevel: values.confidentialityLevel || 'standard',
        departmentId: Number(values.departmentId),
        positionId: Number(values.positionId),
        branchId: Number(values.branchId),
        assignmentStartDate: values.assignmentStartDate,
        hireDate: values.assignmentStartDate,
        ...(values.basicSalary ? { basicSalary: Number(values.basicSalary), allowances: Number(values.allowances || 0) } : {}),
      }),
    }),
    onSuccess: async () => {
      setOpen(false);
      form.reset();
      await client.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The employee could not be registered.'),
  });
  const rows = employees.data?.data ?? [];
  const headers = ['Emp ID', 'Emp name', 'Job', 'Location', 'Hired', 'Status', ...(seesSalary ? ['Salary'] : [])];

  return (
    <section>
      <PageHeader
        title="Employees"
        description={`${employees.data?.meta.total ?? rows.length} records. Click a row to open the employee's profile.`}
        action={can('employees.create') ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImporting(true)}>Import from spreadsheet</Button>
            <Button onClick={() => { setError(''); setOpen(true); }}>Add employee</Button>
          </div>
        ) : null}
      />
      {importing ? <EmployeeImport onClose={() => setImporting(false)} /> : null}
      <form className="mb-3 flex flex-wrap gap-2 rounded-2xl border border-line bg-white p-3 shadow-sm" onSubmit={(event) => { event.preventDefault(); setSearch(draft.trim()); }}>
        <input className={`${controlClass.replace('w-full', '')} min-w-[14rem] flex-1`} placeholder="Name, number or email" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Search employees" />
        {departments.data ? (
          <select className={`${controlClass.replace('w-full', 'w-auto')} min-w-[10rem]`} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} aria-label="Department">
            <option value="">All departments</option>
            {departments.data.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        ) : null}
        <select className={`${controlClass.replace('w-full', 'w-auto')} min-w-[10rem]`} value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option value="current">Current staff</option>
          <option value="active">Active</option>
          <option value="probation">On probation</option>
          <option value="suspended">Suspended</option>
          <option value="exited">Left the company</option>
          <option value="all">All statuses</option>
        </select>
        <Button type="submit">Search</Button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
            <tr>{headers.map((header) => <th key={header} className="whitespace-nowrap px-4 py-3 font-semibold">{header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((employee) => (
              <tr key={employee.id} className="cursor-pointer border-t border-line hover:bg-canvas/60" onClick={() => navigate(`/employees/${employee.id}`)}>
                <td className="whitespace-nowrap px-4 py-3"><Link className="font-semibold text-pine" to={`/employees/${employee.id}`} onClick={(event) => event.stopPropagation()}>{employee.employeeNumber}</Link></td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-ink">{employee.firstName} {employee.lastName}</div>
                  <div className="text-xs text-slate-500">{employee.workEmail || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <div>{employee.positionTitle || '—'}</div>
                  <div className="text-xs text-slate-500">{employee.departmentName || '—'}</div>
                </td>
                <td className="px-4 py-3">{employee.branchName || '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{day(employee.hireDate)}</td>
                <td className="px-4 py-3"><Badge value={employee.employmentStatus} /></td>
                {seesSalary ? <td className="whitespace-nowrap px-4 py-3 tabular-nums">{employee.monthlySalary == null ? '—' : cedis(employee.monthlySalary)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {employees.isLoading ? <Empty>Loading employees…</Empty> : null}
        {employees.data && rows.length === 0 ? <Empty>No employees match this search.</Empty> : null}
      </div>
      {open ? (
        <Modal title="Add employee" wide onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
            {error ? <div className="sm:col-span-2 lg:col-span-3"><ErrorText>{error}</ErrorText></div> : null}
            <Field label="First name *"><input className={controlClass} {...form.register('firstName', { required: true })} /></Field>
            <Field label="Last name *"><input className={controlClass} {...form.register('lastName', { required: true })} /></Field>
            <Field label="Work email"><input className={controlClass} {...form.register('workEmail')} /></Field>
            <Field label="Phone"><input className={controlClass} {...form.register('phone')} /></Field>
            <Field label="Branch *"><select className={controlClass} {...form.register('branchId', { required: true })}><option value="">Select</option>{branches.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            <Field label="Department *"><select className={controlClass} {...form.register('departmentId', { required: true })}><option value="">Select</option>{departments.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            <Field label="Position *"><select className={controlClass} {...form.register('positionId', { required: true })}><option value="">Select</option>{positions.data?.data.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
            <Field label="Start date *"><input className={controlClass} type="date" {...form.register('assignmentStartDate', { required: true })} /></Field>
            <Field label="Employment type *"><select className={controlClass} {...form.register('employmentType', { required: true })}><option value="permanent">Permanent</option><option value="fixed_term">Fixed term</option><option value="temporary">Temporary</option><option value="casual">Casual</option><option value="intern">Intern</option></select></Field>
            <Field label="Status"><select className={controlClass} {...form.register('employmentStatus')}><option value="active">Active</option><option value="probation">On probation</option></select></Field>
            {can('employees.view_confidential') ? <Field label="Confidentiality"><select className={controlClass} {...form.register('confidentialityLevel')}><option value="standard">Standard</option><option value="confidential">Confidential</option><option value="restricted">Restricted</option></select></Field> : null}
            {can('payroll.manage') ? (
              <>
                <Field label="Basic salary (GHS per month)"><input className={controlClass} type="number" min="0.01" step="0.01" inputMode="decimal" {...form.register('basicSalary')} /></Field>
                <Field label="Allowances (GHS per month)"><input className={controlClass} type="number" min="0" step="0.01" inputMode="decimal" {...form.register('allowances')} /></Field>
                <p className="sm:col-span-2 lg:col-span-3 -mt-1 text-xs text-slate-500">Optional. You can also set or change the salary later from the employee's profile.</p>
              </>
            ) : null}
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={create.isPending}>Save employee</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}

// ---- Employee profile ----------------------------------------------------------------------

interface Profile extends EmployeeRow {
  phone: string | null;
  personalEmail?: string;
  nationalId?: string;
  gender: string | null;
  dateOfBirth: string | null;
  address: string | null;
  city: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  nextOfKinName: string | null;
  nextOfKinPhone: string | null;
  probationEndDate: string | null;
  hasPhoto: boolean;
  employmentType: string | null;
  locationName: string | null;
  manager: string | null;
  departmentId: number | null;
  positionId: number | null;
  branchId: number | null;
  qualifications: Array<{ id: number; kind: string; title: string; institution: string | null; level: string | null; yearCompleted: number | null }>;
  history: Array<{ id: string; type: string; title: string; effectiveDate: string | null; description: string | null; by: string | null }>;
  leaveBalances: Array<{ code: string; name: string; entitled: number; used: number; pending: number; available: number }>;
  contracts: Array<{ id: number; title: string; contractType: string; startDate: string; endDate: string | null; status: string; daysLeft: number | null }>;
  letters: Array<{ id: number; letterType: string; subject: string; issuedOn: string }>;
  salary: { basicSalary: number; allowances: number; deductions: number; effectiveFrom: string } | null;
  canSeeSalary: boolean;
}

type Tab = 'Overview' | 'Qualifications' | 'Compensation' | 'Documents' | 'History';
type Action = 'edit' | 'promote' | 'transfer' | 'suspend' | 'reinstate' | 'deactivate';

export function EmployeeDetailPage() {
  const { id } = useParams();
  const { can, user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('Overview');
  const [action, setAction] = useState<Action | null>(null);
  const [photoError, setPhotoError] = useState('');
  const path = `/hr/employees/${id}/profile`;
  const profile = useFarmQuery<Profile>(path);
  const record = profile.data;
  const own = user?.employeeId != null && Number(id) === user.employeeId;
  const hr = can('hr.manage');
  const photo = useFarmAction(async (file: File) => {
    if (!['image/png', 'image/jpeg'].includes(file.type)) throw new ApiError(422, 'Choose a JPEG or PNG picture.');
    if (file.size > 5 * 1024 * 1024) throw new ApiError(413, 'The picture must be 5 MB or smaller.');
    return send(`/hr/employees/${id}/photo`, 'POST', { fileName: file.name, contentType: file.type, contentBase64: await readBase64(file) });
  }, { onDone: () => setPhotoError('') });
  const [photoVersion, setPhotoVersion] = useState(0);

  if (profile.isLoading) return <p className="text-sm text-slate-500">Loading employee…</p>;
  if (profile.isError || !record) {
    return <ErrorText>{profile.error instanceof ApiError ? profile.error.message : 'The employee could not be loaded.'}</ErrorText>;
  }
  const initialsText = `${record.firstName[0] ?? ''}${record.lastName[0] ?? ''}`.toUpperCase();
  const status = record.employmentStatus;
  const actions: Array<{ key: Action; label: string; danger?: boolean; show: boolean }> = [
    { key: 'edit', label: 'Edit details', show: can('employees.edit') },
    { key: 'promote', label: 'Promote', show: hr && status !== 'exited' },
    { key: 'transfer', label: 'Transfer', show: hr && status !== 'exited' },
    { key: 'suspend', label: 'Suspend', show: hr && (status === 'active' || status === 'probation') },
    { key: 'reinstate', label: 'Reinstate', show: hr && status === 'suspended' },
    { key: 'deactivate', label: 'Deactivate', danger: true, show: hr && status !== 'exited' },
  ];

  return (
    <section>
      <button className="mb-3 text-sm font-semibold text-pine" onClick={() => navigate(own && !can('employees.view') ? '/' : '/employees')} type="button">
        {own && !can('employees.view') ? 'Back to dashboard' : 'Back to employees'}
      </button>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <label className={`group relative h-20 w-20 shrink-0 ${hr || own ? 'cursor-pointer' : ''}`} title={hr || own ? 'Click to change the photo' : undefined}>
            {hr || own ? (
              <input className="sr-only" type="file" accept="image/jpeg,image/png" disabled={photo.isPending}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) photo.mutate(file, { onSuccess: () => setPhotoVersion((value) => value + 1), onError: () => setPhotoError(photo.error) }); }} />
            ) : null}
            {record.hasPhoto ? (
              <img src={`/api/v1/hr/employees/${record.id}/photo?v=${photoVersion}`} alt="" className="h-20 w-20 rounded-full border border-line object-cover" />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-full bg-brand-gradient text-xl font-bold text-white">{initialsText}</div>
            )}
            {hr || own ? (
              <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-[#28B551] text-white">
                <Camera size={14} />
              </span>
            ) : null}
          </label>
          <div>
            <h1 className="font-display text-2xl font-bold text-navy">{record.firstName} {record.lastName}</h1>
            <p className="text-sm text-slate-500">{record.employeeNumber} · {record.positionTitle || 'No current position'} · {record.departmentName || 'No department'}</p>
            <div className="mt-1"><Badge value={status} /></div>
            {photo.isPending ? <p className="mt-1 text-xs text-slate-500">Saving photo…</p> : null}
            {photoError || photo.error ? <p className="mt-1 text-xs text-red-600">{photoError || photo.error}</p> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.filter((item) => item.show).map((item) => (
            <Button key={item.key} variant={item.danger ? 'danger' : 'secondary'} onClick={() => setAction(item.key)}>{item.label}</Button>
          ))}
        </div>
      </div>
      <Tabs tabs={['Overview', 'Qualifications', 'Compensation', 'Documents', 'History'] as const} value={tab} onChange={setTab} />
      {tab === 'Overview' ? <Overview record={record} /> : null}
      {tab === 'Qualifications' ? <Qualifications record={record} canEdit={hr || own} /> : null}
      {tab === 'Compensation' ? (
        can('payroll.manage') ? <SalarySection employeeId={record.id} /> : record.salary ? (
          <div className="grid gap-3 sm:grid-cols-4">
            <Info label="Basic salary" value={cedis(record.salary.basicSalary)} />
            <Info label="Allowances" value={cedis(record.salary.allowances)} />
            <Info label="Other deductions" value={cedis(record.salary.deductions)} />
            <Info label="Effective from" value={day(record.salary.effectiveFrom)} />
          </div>
        ) : <Empty>{record.canSeeSalary ? 'No salary recorded yet.' : 'Salary details are visible to payroll only.'}</Empty>
      ) : null}
      {tab === 'Documents' ? <Documents record={record} canAdd={hr} /> : null}
      {tab === 'History' ? <History record={record} /> : null}
      {action === 'edit' ? <EditDetails record={record} onClose={() => setAction(null)} /> : null}
      {action === 'promote' || action === 'transfer' ? <PlacementAction record={record} kind={action} onClose={() => setAction(null)} /> : null}
      {action === 'suspend' || action === 'reinstate' || action === 'deactivate' ? <StatusAction record={record} kind={action} onClose={() => setAction(null)} /> : null}
    </section>
  );
}

function Card({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line bg-white p-5 shadow-sm ${className}`}>
      <h2 className="mb-3 font-display text-base font-semibold text-navy">{title}</h2>
      {children}
    </div>
  );
}

function Facts({ items }: { items: Array<[string, ReactNode, boolean?]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map(([name, value, wide]) => (
        <div key={name} className={wide ? 'col-span-2' : ''}>
          <dt className="text-slate-500">{name}</dt>
          <dd className="font-semibold text-ink">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function Overview({ record }: { record: Profile }) {
  const join = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(' · ') || null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Personal">
        <Facts items={[
          ['Gender', record.gender ? words(record.gender) : null],
          ['Date of birth', record.dateOfBirth ? day(record.dateOfBirth) : null],
          ['Phone', record.phone],
          ['Email', record.workEmail],
          ['Address', [record.address, record.city].filter(Boolean).join(', ') || null, true],
          ['Emergency contact', join(record.emergencyName, record.emergencyPhone)],
          ['Next of kin', join(record.nextOfKinName, record.nextOfKinPhone)],
        ]} />
      </Card>
      <Card title="Job">
        <Facts items={[
          ['Title', record.positionTitle],
          ['Type', record.employmentType ? words(record.employmentType) : null],
          ['Location', join(record.branchName, record.locationName)],
          ['Manager', record.manager],
          ['Hired', record.hireDate ? day(record.hireDate) : null],
          ['Probation ends', record.probationEndDate ? day(record.probationEndDate) : null],
        ]} />
      </Card>
      <Card title="Leave balances this year" className="md:col-span-2">
        {record.leaveBalances.length === 0 ? <p className="text-sm text-slate-500">No leave balances to show.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {record.leaveBalances.map((balance) => (
              <div key={balance.code} className="rounded-xl bg-canvas px-3 py-2 text-sm">
                <div className="font-semibold text-ink">{balance.name}</div>
                <div className="text-slate-500">{balance.available} days left · {balance.used} used{balance.pending ? ` · ${balance.pending} pending` : ''}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

const qualificationKinds: Array<{ kind: string; title: string; add: string; institution: string; level?: string }> = [
  { kind: 'education', title: 'Education', add: 'Add education', institution: 'School or university', level: 'Award (e.g. BSc)' },
  { kind: 'qualification', title: 'Professional qualifications', add: 'Add qualification', institution: 'Awarding body' },
  { kind: 'skill', title: 'Skills', add: 'Add skill', institution: '', level: 'Level' },
  { kind: 'experience', title: 'Work experience', add: 'Add experience', institution: 'Employer' },
];

function Qualifications({ record, canEdit }: { record: Profile; canEdit: boolean }) {
  const [adding, setAdding] = useState<(typeof qualificationKinds)[number] | null>(null);
  const save = useFarmAction((body: Record<string, unknown>) => send(`/hr/employees/${record.id}/qualifications`, 'POST', body), { onDone: () => setAdding(null) });
  const remove = useFarmAction((qualificationId: number) => api(`/v1/hr/employees/${record.id}/qualifications/${qualificationId}`, { method: 'DELETE' }));
  const fields = (kind: (typeof qualificationKinds)[number]): FieldDef[] => [
    { name: 'title', label: kind.kind === 'experience' ? 'Role' : kind.kind === 'skill' ? 'Skill' : 'Qualification', required: true },
    ...(kind.institution ? [{ name: 'institution', label: kind.institution }] : []),
    ...(kind.level ? [{ name: 'level', label: kind.level, ...(kind.kind === 'skill' ? { type: 'select' as const, options: ['Basic', 'Proficient', 'Advanced', 'Expert'].map((value) => ({ value, label: value })) } : {}) }] : []),
    ...(kind.kind !== 'skill' ? [{ name: 'yearCompleted', label: kind.kind === 'experience' ? 'Year left' : 'Year completed', type: 'number' as const, step: '1' }] : []),
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {remove.error ? <div className="lg:col-span-2"><ErrorText>{remove.error}</ErrorText></div> : null}
      {qualificationKinds.map((kind) => {
        const rows = record.qualifications.filter((item) => item.kind === kind.kind);
        return (
          <Card key={kind.kind} title={kind.title}>
            {rows.length === 0 ? <p className="text-sm text-slate-500">None recorded.</p> : (
              <ul className="divide-y divide-line text-sm">
                {rows.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                    <span>
                      <span className="font-semibold text-ink">{item.title}</span>
                      <span className="block text-slate-500">{[item.institution, item.level, item.yearCompleted].filter(Boolean).join(' · ') || ' '}</span>
                    </span>
                    {canEdit ? <button type="button" className="text-xs font-semibold text-red-600 hover:underline" onClick={() => remove.mutate(item.id)}>Remove</button> : null}
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? <Button className="mt-3" variant="secondary" onClick={() => { save.setError(''); setAdding(kind); }}>{kind.add}</Button> : null}
          </Card>
        );
      })}
      {adding ? (
        <FormModal title={adding.add} fields={fields(adding)} submitLabel="Add" pending={save.isPending} error={save.error}
          onClose={() => setAdding(null)} onSubmit={(body) => save.mutate({ ...body, kind: adding.kind })} />
      ) : null}
    </div>
  );
}

function Documents({ record, canAdd }: { record: Profile; canAdd: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Contracts">
        {record.contracts.length === 0 ? <p className="text-sm text-slate-500">No contracts recorded.</p> : (
          <ul className="divide-y divide-line text-sm">
            {record.contracts.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                <span>
                  <span className="font-semibold text-ink">{item.title}</span>
                  <span className="block text-slate-500">{day(item.startDate)} to {item.endDate ? day(item.endDate) : 'open-ended'}</span>
                </span>
                <Badge value={item.status} />
              </li>
            ))}
          </ul>
        )}
        <Link to="/hr/contracts" className="mt-3 inline-block text-sm font-semibold text-pine">Open Contracts & Documents</Link>
      </Card>
      <Card title="Letters">
        {record.letters.length === 0 ? <p className="text-sm text-slate-500">No letters issued.</p> : (
          <ul className="divide-y divide-line text-sm">
            {record.letters.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                <Link to={`/hr/letters/${item.id}`} className="font-semibold text-pine">{item.subject}</Link>
                <span className="text-slate-500">{day(item.issuedOn)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm lg:col-span-2">
        <Attachments id={record.id} canAdd={canAdd} path={`/hr/employees/${record.id}/documents`} title="Uploaded documents" />
      </div>
    </div>
  );
}

function History({ record }: { record: Profile }) {
  if (record.history.length === 0) return <Empty>No history yet.</Empty>;
  return (
    <ol className="relative ml-3 border-l border-line">
      {record.history.map((item) => (
        <li key={item.id} className="mb-5 ml-5">
          <span className="absolute -left-[7px] mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#28B551]" />
          <div className="text-sm font-semibold text-ink">{item.title}</div>
          <div className="text-xs text-slate-500">{day(item.effectiveDate)}{item.by ? ` · recorded by ${item.by}` : ''}</div>
          {item.description ? <div className="mt-1 text-sm text-slate-600">{item.description}</div> : null}
        </li>
      ))}
    </ol>
  );
}

function EditDetails({ record, onClose }: { record: Profile; onClose: () => void }) {
  const { can } = useAuth();
  const client = useQueryClient();
  const save = useFarmAction((body: Record<string, unknown>) => send(`/employees/${record.id}`, 'PATCH', body), {
    onDone: onClose, extraKeys: [['employees']],
  });
  const confidential = can('employees.view_confidential');
  const fields: FieldDef[] = [
    { name: 'firstName', label: 'First name', required: true },
    { name: 'lastName', label: 'Last name', required: true },
    { name: 'otherNames', label: 'Other names' },
    { name: 'workEmail', label: 'Work email' },
    { name: 'phone', label: 'Phone' },
    ...(confidential ? [
      { name: 'gender', label: 'Gender', type: 'select' as const, options: [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['undisclosed', 'Prefer not to say']].map(([value, text]) => ({ value, label: text })) },
      { name: 'dateOfBirth', label: 'Date of birth', type: 'date' as const },
    ] : []),
    { name: 'address', label: 'Address', wide: true },
    { name: 'city', label: 'City or town' },
    { name: 'emergencyName', label: 'Emergency contact name' },
    { name: 'emergencyPhone', label: 'Emergency contact phone' },
    { name: 'nextOfKinName', label: 'Next of kin' },
    { name: 'nextOfKinPhone', label: 'Next of kin phone' },
    { name: 'hireDate', label: 'Date hired', type: 'date' },
    { name: 'probationEndDate', label: 'Probation ends', type: 'date' },
  ];
  const initial: Record<string, unknown> = {
    firstName: record.firstName, lastName: record.lastName, otherNames: (record as { otherNames?: string | null }).otherNames ?? null,
    workEmail: record.workEmail, phone: record.phone, gender: record.gender, dateOfBirth: record.dateOfBirth ? day(record.dateOfBirth) : null,
    address: record.address, city: record.city, emergencyName: record.emergencyName, emergencyPhone: record.emergencyPhone,
    nextOfKinName: record.nextOfKinName, nextOfKinPhone: record.nextOfKinPhone,
    hireDate: record.hireDate ? day(record.hireDate) : null, probationEndDate: record.probationEndDate ? day(record.probationEndDate) : null,
  };
  return (
    <FormModal wide title="Edit details" fields={fields} initial={initial} submitLabel="Save changes" pending={save.isPending} error={save.error} onClose={onClose}
      onSubmit={(body) => {
        // Required dates cannot be cleared; leave them out when blank.
        if (body.hireDate === null) delete body.hireDate;
        save.mutate(body, { onSuccess: () => client.invalidateQueries({ queryKey: ['employee', String(record.id)] }) });
      }} />
  );
}

function PlacementAction({ record, kind, onClose }: { record: Profile; kind: 'promote' | 'transfer'; onClose: () => void }) {
  const { can } = useAuth();
  const { branches, departments, positions } = useOptions();
  const save = useFarmAction((body: Record<string, unknown>) => send(`/hr/employees/${record.id}/actions`, 'POST', { ...body, type: kind }), {
    onDone: onClose, extraKeys: [['employees'], ['employee-salary', record.id]],
  });
  const today = new Date().toISOString().slice(0, 10);
  const fields: FieldDef[] = [
    { name: 'positionId', label: kind === 'promote' ? 'New position' : 'Position', type: 'select', required: true, options: (positions.data?.data ?? []).map((item) => ({ value: item.id, label: item.title ?? item.code })) },
    { name: 'departmentId', label: 'Department', type: 'select', required: true, options: (departments.data?.data ?? []).map((item) => ({ value: item.id, label: item.name ?? item.code })) },
    { name: 'branchId', label: 'Branch', type: 'select', required: true, options: (branches.data?.data ?? []).map((item) => ({ value: item.id, label: item.name ?? item.code })) },
    { name: 'effectiveDate', label: 'Effective from', type: 'date', required: true },
    ...(kind === 'promote' && can('payroll.manage') ? [{ name: 'basicSalary', label: 'New basic salary (GHS per month)', type: 'number' as const, step: '0.01', help: 'Optional. Leave blank to keep the current salary.' }] : []),
    { name: 'reason', label: 'Reason', type: 'textarea', required: true },
  ];
  if (!positions.data || !departments.data || !branches.data) {
    return <Modal title={kind === 'promote' ? 'Promote' : 'Transfer'} onClose={onClose}><p className="text-sm text-slate-500">Loading…</p></Modal>;
  }
  return (
    <FormModal wide title={kind === 'promote' ? `Promote ${record.firstName}` : `Transfer ${record.firstName}`} fields={fields}
      initial={{ departmentId: record.departmentId, branchId: record.branchId, positionId: kind === 'transfer' ? record.positionId : null, effectiveDate: today }}
      note={`Now: ${record.positionTitle ?? 'no position'}, ${record.departmentName ?? 'no department'}, ${record.branchName ?? 'no branch'}. The current assignment is closed and kept in the history.`}
      submitLabel={kind === 'promote' ? 'Promote' : 'Transfer'} pending={save.isPending} error={save.error} onClose={onClose}
      onSubmit={(body) => { if (body.basicSalary == null) delete body.basicSalary; save.mutate(body); }} />
  );
}

function StatusAction({ record, kind, onClose }: { record: Profile; kind: 'suspend' | 'reinstate' | 'deactivate'; onClose: () => void }) {
  const save = useFarmAction((body: Record<string, unknown>) => send(`/hr/employees/${record.id}/actions`, 'POST', { ...body, type: kind }), {
    onDone: onClose, extraKeys: [['employees']],
  });
  const titles = { suspend: 'Suspend', reinstate: 'Reinstate', deactivate: 'Deactivate' };
  const notes = {
    suspend: `${record.firstName} stays on the books but is marked suspended until reinstated.`,
    reinstate: `${record.firstName} returns to active service.`,
    deactivate: `${record.firstName} is recorded as having left the company. Their assignment ends and an exit record is opened for clearance in Exit Management.`,
  };
  return (
    <FormModal title={`${titles[kind]} ${record.firstName} ${record.lastName}`} note={notes[kind]}
      fields={[
        { name: 'effectiveDate', label: kind === 'deactivate' ? 'Last working day' : 'Effective from', type: 'date', required: true },
        { name: 'reason', label: 'Reason', type: 'textarea', required: true },
      ]}
      initial={{ effectiveDate: new Date().toISOString().slice(0, 10) }}
      submitLabel={titles[kind]} pending={save.isPending} error={save.error} onClose={onClose} onSubmit={(body) => save.mutate(body)} />
  );
}

interface SalaryRecord {
  id: number;
  effectiveFrom: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  notes: string | null;
  isCurrent: boolean;
  recordedBy: string;
}

const cedis = (value: number) => `GHS ${value.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function SalarySection({ employeeId }: { employeeId: number }) {
  const client = useQueryClient();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const salary = useQuery({
    queryKey: ['employee-salary', employeeId],
    queryFn: () => api<{ data: { current: SalaryRecord | null; history: SalaryRecord[] } }>(`/v1/payroll/compensation/${employeeId}`),
  });
  const form = useForm<Record<string, string>>();
  const save = useMutation({
    mutationFn: (values: Record<string, string>) => api('/v1/payroll/compensation', {
      method: 'POST',
      body: JSON.stringify({
        employeeId,
        effectiveFrom: values.effectiveFrom,
        basicSalary: Number(values.basicSalary),
        allowances: Number(values.allowances || 0),
        deductions: Number(values.deductions || 0),
        ...(values.notes ? { notes: values.notes } : {}),
      }),
    }),
    onSuccess: async () => {
      setEditing(false);
      setError('');
      await client.invalidateQueries({ queryKey: ['employee-salary', employeeId] });
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The salary could not be saved.'),
  });
  if (salary.isError) return null;
  const current = salary.data?.data.current ?? null;
  const history = salary.data?.data.history ?? [];

  function startEditing() {
    form.reset({
      effectiveFrom: new Date().toISOString().slice(0, 10),
      basicSalary: current ? String(current.basicSalary) : '',
      allowances: current ? String(current.allowances) : '0',
      deductions: current ? String(current.deductions) : '0',
      notes: '',
    });
    setError('');
    setEditing(true);
  }

  return (
    <div className="mt-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Salary</h2>
        {!editing ? <Button type="button" variant="secondary" onClick={startEditing}>{current ? 'Change salary' : 'Set salary'}</Button> : null}
      </div>
      {current ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <Info label="Basic salary" value={cedis(current.basicSalary)} />
          <Info label="Allowances" value={cedis(current.allowances)} />
          <Info label="Other deductions" value={cedis(current.deductions)} />
          <Info label="Effective from" value={current.effectiveFrom} />
        </div>
      ) : salary.isLoading ? null : (
        <p className="rounded-lg border border-dashed border-line bg-white px-4 py-3 text-sm text-slate-500">No salary recorded. This employee will not appear on payroll until a basic salary is set.</p>
      )}
      {editing ? (
        <form className="mt-3 grid max-w-3xl gap-3 rounded-2xl border border-line bg-white shadow-sm p-4 sm:grid-cols-2" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
          {error ? <div className="sm:col-span-2"><ErrorText>{error}</ErrorText></div> : null}
          <Field label="Basic salary (GHS per month)"><input className={controlClass} type="number" min="0.01" step="0.01" inputMode="decimal" {...form.register('basicSalary', { required: true })} /></Field>
          <Field label="Allowances (GHS per month)"><input className={controlClass} type="number" min="0" step="0.01" inputMode="decimal" {...form.register('allowances')} /></Field>
          <Field label="Other deductions (GHS per month)"><input className={controlClass} type="number" min="0" step="0.01" inputMode="decimal" {...form.register('deductions')} /></Field>
          <Field label="Effective from"><input className={controlClass} type="date" {...form.register('effectiveFrom', { required: true })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason for change (optional)"><input className={controlClass} {...form.register('notes')} /></Field></div>
          <p className="sm:col-span-2 text-xs text-slate-500">The previous salary is kept in the history below. It is not overwritten.</p>
          <div className="sm:col-span-2 flex gap-2">
            <Button type="submit" disabled={save.isPending}>Save salary</Button>
            <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : null}
      {history.length > 1 ? (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
              <tr>{['Effective from', 'Basic', 'Allowances', 'Deductions', 'Recorded by', 'Note'].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id} className="border-t border-line">
                  <td className="px-4 py-3">{row.effectiveFrom}{row.isCurrent ? ' · current' : ''}</td>
                  <td className="px-4 py-3">{cedis(row.basicSalary)}</td>
                  <td className="px-4 py-3">{cedis(row.allowances)}</td>
                  <td className="px-4 py-3">{cedis(row.deductions)}</td>
                  <td className="px-4 py-3">{row.recordedBy}</td>
                  <td className="px-4 py-3">{row.notes ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return <div className="rounded-2xl border border-line bg-white shadow-sm px-4 py-3"><div className="text-xs uppercase tracking-wide text-slate-500">{label}</div><div className="mt-1 text-sm font-semibold">{value}</div></div>;
}
