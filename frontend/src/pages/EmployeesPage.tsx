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
  const navigate = useNavigate();
  const seesSalary = can('payroll.manage') || can('payroll.view') || can('payroll.verify');
  const employees = useQuery({
    queryKey: ['employees', search, departmentId, status],
    queryFn: () => api<{ data: EmployeeRow[]; meta: { total: number } }>(
      `/v1/employees?pageSize=200&status=${status}&search=${encodeURIComponent(search)}${departmentId ? `&departmentId=${departmentId}` : ''}`,
    ),
  });
  const { departments } = useOptions();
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
            <Button onClick={() => setOpen(true)}>Add employee</Button>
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
      {open ? <NewEmployeeDialog onClose={() => setOpen(false)} /> : null}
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
  otherPhone: string | null;
  region: string | null;
  emergencyRelationship: string | null;
  nextOfKinRelationship: string | null;
  ssnitNumber: string | null;
  tinNumber: string | null;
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
          <dd className="break-words font-semibold text-ink">{value || '—'}</dd>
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
          ['Phone', join(record.phone, record.otherPhone)],
          ['Email', record.workEmail],
          ['Address', [record.address, record.city, record.region].filter(Boolean).join(', ') || null, true],
          ['Emergency contact', record.emergencyName ? join(record.emergencyName, record.emergencyRelationship, record.emergencyPhone) : record.emergencyPhone],
          ['Next of kin', record.nextOfKinName ? join(record.nextOfKinName, record.nextOfKinRelationship, record.nextOfKinPhone) : record.nextOfKinPhone],
          ...(record.ssnitNumber || record.tinNumber ? [['SSNIT number', record.ssnitNumber], ['TIN', record.tinNumber]] as Array<[string, ReactNode]> : []),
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
    { name: 'otherPhone', label: 'Other phone' },
    ...(confidential ? [
      { name: 'gender', label: 'Gender', type: 'select' as const, options: [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['undisclosed', 'Prefer not to say']].map(([value, text]) => ({ value, label: text })) },
      { name: 'dateOfBirth', label: 'Date of birth', type: 'date' as const },
    ] : []),
    { name: 'address', label: 'Address', wide: true },
    { name: 'city', label: 'City or town' },
    { name: 'region', label: 'Region', type: 'select', options: ghanaRegions.map((value) => ({ value, label: value })) },
    { name: 'emergencyName', label: 'Emergency contact name' },
    { name: 'emergencyPhone', label: 'Emergency contact phone' },
    { name: 'emergencyRelationship', label: 'Emergency relationship', type: 'select', options: relationships.map((value) => ({ value, label: value })) },
    { name: 'nextOfKinName', label: 'Next of kin' },
    { name: 'nextOfKinPhone', label: 'Next of kin phone' },
    { name: 'nextOfKinRelationship', label: 'Next of kin relationship', type: 'select', options: relationships.map((value) => ({ value, label: value })) },
    // Only people who can see the statutory numbers may change them; a hidden value must not be blanked.
    ...(confidential || can('payroll.manage') || can('payroll.view') ? [{ name: 'ssnitNumber', label: 'SSNIT number' }, { name: 'tinNumber', label: 'TIN' }] : []),
    { name: 'hireDate', label: 'Date hired', type: 'date' },
    { name: 'probationEndDate', label: 'Probation ends', type: 'date' },
  ];
  const initial: Record<string, unknown> = {
    firstName: record.firstName, lastName: record.lastName, otherNames: (record as { otherNames?: string | null }).otherNames ?? null,
    workEmail: record.workEmail, phone: record.phone, gender: record.gender, dateOfBirth: record.dateOfBirth ? day(record.dateOfBirth) : null,
    address: record.address, city: record.city, region: record.region, otherPhone: record.otherPhone,
    emergencyRelationship: record.emergencyRelationship, nextOfKinRelationship: record.nextOfKinRelationship,
    ssnitNumber: record.ssnitNumber, tinNumber: record.tinNumber, emergencyName: record.emergencyName, emergencyPhone: record.emergencyPhone,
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

// ---- New employee ----------------------------------------------------------------------------

const ghanaRegions = [
  'Greater Accra', 'Ashanti', 'Central', 'Eastern', 'Western', 'Western North', 'Volta', 'Oti', 'Northern',
  'Savannah', 'North East', 'Upper East', 'Upper West', 'Bono', 'Bono East', 'Ahafo',
];
const relationships = ['Spouse', 'Parent', 'Child', 'Sibling', 'Relative', 'Friend', 'Guardian', 'Other'];

/** Registers an employee with the full record HR keeps, in one landscape form. */
function NewEmployeeDialog({ onClose }: { onClose: () => void }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const [login, setLogin] = useState<{ employeeId: number; name: string; username: string; temporaryPassword: string } | null>(null);
  const { branches, departments, positions } = useOptions();
  const managers = useQuery({ queryKey: ['employees', 'picker'], queryFn: () => api<{ data: EmployeeRow[] }>('/v1/employees?pageSize=200&status=current') });
  const confidential = can('employees.view_confidential');
  const canLogin = can('hr.manage') || can('users.manage');
  const form = useForm<Record<string, string | boolean>>({
    defaultValues: { city: 'Accra', region: 'Greater Accra', emergencyRelationship: 'Spouse', nextOfKinRelationship: 'Parent', createLogin: false },
  });
  const text = (value: string | boolean | undefined) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const create = useMutation({
    mutationFn: (values: Record<string, string | boolean>) => {
      const hired = String(values.hireDate);
      return api<{ data: { id: number; firstName: string; lastName: string; login?: { username: string; temporaryPassword: string } } }>('/v1/employees', {
        method: 'POST',
        body: JSON.stringify({
          firstName: text(values.firstName), otherNames: text(values.otherNames), lastName: text(values.lastName),
          ...(confidential ? { gender: text(values.gender), dateOfBirth: text(values.dateOfBirth) } : {}),
          workEmail: text(values.workEmail), phone: text(values.phone), otherPhone: text(values.otherPhone),
          address: text(values.address), city: text(values.city), region: text(values.region),
          emergencyName: text(values.emergencyName), emergencyPhone: text(values.emergencyPhone), emergencyRelationship: text(values.emergencyName) ? text(values.emergencyRelationship) : null,
          nextOfKinName: text(values.nextOfKinName), nextOfKinPhone: text(values.nextOfKinPhone), nextOfKinRelationship: text(values.nextOfKinName) ? text(values.nextOfKinRelationship) : null,
          departmentId: Number(values.departmentId), positionId: Number(values.positionId), branchId: Number(values.branchId),
          employmentType: values.employmentType, employmentStatus: text(values.probationEndDate) ? 'probation' : 'active',
          supervisorEmployeeId: values.supervisorEmployeeId ? Number(values.supervisorEmployeeId) : null,
          assignmentStartDate: hired, hireDate: hired, probationEndDate: text(values.probationEndDate), contractEndDate: text(values.contractEndDate),
          ...(can('payroll.manage') && text(values.basicSalary) ? { basicSalary: Number(values.basicSalary) } : {}),
          ssnitNumber: text(values.ssnitNumber), tinNumber: text(values.tinNumber),
          createLogin: canLogin && values.createLogin === true,
        }),
      });
    },
    onSuccess: async (response) => {
      await client.invalidateQueries({ queryKey: ['employees'] });
      const created = response.data;
      if (created.login) {
        setLogin({ employeeId: created.id, name: `${created.firstName} ${created.lastName}`, ...created.login });
      } else {
        onClose();
        navigate(`/employees/${created.id}`);
      }
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The employee could not be registered.'),
  });

  if (login) {
    return (
      <Modal title="Sign-in created" onClose={() => { onClose(); navigate(`/employees/${login.employeeId}`); }}>
        <div className="grid gap-3 text-sm">
          <p>{login.name} can now sign in to the employee self-service portal. Give them these details in person. The password is shown only this once, and they must change it when they first sign in.</p>
          <div className="grid gap-2 rounded-xl border border-line bg-canvas p-4">
            <div><span className="text-slate-500">Username</span><div className="font-mono text-base font-semibold">{login.username}</div></div>
            <div><span className="text-slate-500">Temporary password</span><div className="select-all font-mono text-base font-semibold">{login.temporaryPassword}</div></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => navigator.clipboard?.writeText(`${login.username}\n${login.temporaryPassword}`)}>Copy</Button>
            <Button type="button" onClick={() => { onClose(); navigate(`/employees/${login.employeeId}`); }}>Done</Button>
          </div>
        </div>
      </Modal>
    );
  }

  const full = 'sm:col-span-2 lg:col-span-3';
  const section = (title: string) => <h3 className={`${full} mt-2 border-b border-line pb-1 text-xs font-bold uppercase tracking-[0.12em] text-slate-500`}>{title}</h3>;
  const input = (name: string, label: string, options: { type?: string; required?: boolean; wide?: boolean } = {}) => (
    <div className={options.wide ? full : ''}>
      <Field label={`${label}${options.required ? ' *' : ''}`}>
        <input className={controlClass} type={options.type ?? 'text'} {...form.register(name, { required: options.required })} />
      </Field>
    </div>
  );
  const select = (name: string, label: string, choices: Array<{ value: string | number; label: string }>, options: { required?: boolean; blank?: string } = {}) => (
    <Field label={`${label}${options.required ? ' *' : ''}`}>
      <select className={controlClass} {...form.register(name, { required: options.required })}>
        <option value="">{options.blank ?? 'Select'}</option>
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </Field>
  );
  const plain = (values: string[]) => values.map((value) => ({ value, label: value }));

  return (
    <Modal title="New employee" wide onClose={onClose}>
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={form.handleSubmit((values) => { setError(''); create.mutate(values); })}>
        {error ? <div className={full}><ErrorText>{error}</ErrorText></div> : null}
        {section('Personal details')}
        {input('firstName', 'First name', { required: true })}
        {input('otherNames', 'Middle name')}
        {input('lastName', 'Last name', { required: true })}
        {confidential ? select('gender', 'Gender', [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }, { value: 'undisclosed', label: 'Prefer not to say' }]) : null}
        {confidential ? input('dateOfBirth', 'Date of birth', { type: 'date' }) : null}
        {input('workEmail', 'Email', { type: 'email' })}
        {input('phone', 'Phone', { type: 'tel' })}
        {input('otherPhone', 'Other phone', { type: 'tel' })}
        {input('address', 'Address')}
        {input('city', 'City')}
        {select('region', 'Region', plain(ghanaRegions))}

        {section('Emergency contact and next of kin')}
        {input('emergencyName', 'Emergency contact')}
        {input('emergencyPhone', 'Emergency phone', { type: 'tel' })}
        {select('emergencyRelationship', 'Emergency relationship', plain(relationships))}
        {input('nextOfKinName', 'Next of kin')}
        {input('nextOfKinPhone', 'Next of kin phone', { type: 'tel' })}
        {select('nextOfKinRelationship', 'Next of kin relationship', plain(relationships))}

        {section('Job')}
        {select('departmentId', 'Department', (departments.data?.data ?? []).map((item) => ({ value: item.id, label: item.name ?? item.code })), { required: true })}
        {select('positionId', 'Job title', (positions.data?.data ?? []).map((item) => ({ value: item.id, label: item.title ?? item.code })), { required: true })}
        {select('employmentType', 'Employment type', [
          { value: 'permanent', label: 'Permanent' }, { value: 'fixed_term', label: 'Fixed term' }, { value: 'temporary', label: 'Temporary' },
          { value: 'casual', label: 'Casual' }, { value: 'intern', label: 'Internship' },
        ], { required: true })}
        {select('branchId', 'Location', (branches.data?.data ?? []).map((item) => ({ value: item.id, label: item.name ?? item.code })), { required: true })}
        {select('supervisorEmployeeId', 'Reporting manager', (managers.data?.data ?? []).map((item) => ({ value: item.id, label: `${item.firstName} ${item.lastName}` })), { blank: 'None' })}
        {input('hireDate', 'Employment date', { type: 'date', required: true })}
        {input('probationEndDate', 'Probation ends', { type: 'date' })}
        {input('contractEndDate', 'Contract end', { type: 'date' })}

        {section('Pay and statutory numbers')}
        {can('payroll.manage') ? input('basicSalary', 'Basic salary (GHS)', { type: 'number' }) : null}
        {input('ssnitNumber', 'SSNIT number')}
        {input('tinNumber', 'TIN')}

        {canLogin ? (
          <label className={`${full} mt-1 flex items-center gap-2 text-sm font-semibold text-slate-700`}>
            <input type="checkbox" className="h-4 w-4" {...form.register('createLogin')} />
            Create a sign-in and show the temporary password once
          </label>
        ) : null}
        <p className={`${full} -mt-1 text-xs text-slate-500`}>
          The sign-in gives the employee self-service only (their own leave, payslips and profile). It needs an email address. Set a probation end date to start them on probation. Leave the contract end blank for an open-ended contract.
        </p>
        <div className={`${full} flex justify-end gap-2`}>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Save employee'}</Button>
        </div>
      </form>
    </Modal>
  );
}
