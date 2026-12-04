import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, controlClass, Empty, ErrorText, Field, Modal, PageHeader } from '../components/ui';
import { EmployeeImport } from '../components/EmployeeImport';

interface EmployeeRow {
  id: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  workEmail: string | null;
  employmentStatus: string;
  confidentialityLevel: string;
  departmentName: string | null;
  positionTitle: string | null;
  branchName: string | null;
}

interface Option { id: number; name?: string; title?: string; code: string }

export function EmployeesPage() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const employees = useQuery({
    queryKey: ['employees', search],
    queryFn: () => api<{ data: EmployeeRow[] }>(`/v1/employees?pageSize=50&search=${encodeURIComponent(search)}`),
  });
  const branches = useQuery({ queryKey: ['branch-options'], enabled: open, queryFn: () => api<{ data: Option[] }>('/v1/organisation/branches?pageSize=200') });
  const departments = useQuery({ queryKey: ['department-options'], enabled: open, queryFn: () => api<{ data: Option[] }>('/v1/organisation/departments?pageSize=200') });
  const positions = useQuery({ queryKey: ['position-options'], enabled: open, queryFn: () => api<{ data: Array<Option & { title: string; departmentId: number | null }> }>('/v1/organisation/positions?pageSize=200') });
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

  return (
    <section>
      <PageHeader
        title="Employees"
        description="Each person is an employee record. Their login, role, and current assignment are separate and keep their history."
        action={can('employees.create') ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImporting(true)}>Import from spreadsheet</Button>
            <Button onClick={() => { setError(''); setOpen(true); }}>Register employee</Button>
          </div>
        ) : null}
      />
      {importing ? <EmployeeImport onClose={() => setImporting(false)} /> : null}
      <input className={`${controlClass} mb-3 max-w-xs`} placeholder="Search name or number" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search employees" />
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {['Number', 'Name', 'Department', 'Position', 'Branch', 'Status'].map((header) => <th key={header} className="px-4 py-3 font-semibold">{header}</th>)}
            </tr>
          </thead>
          <tbody>
            {employees.data?.data.map((employee) => (
              <tr key={employee.id} className="border-t border-line">
                <td className="px-4 py-3"><Link className="font-semibold text-pine" to={`/employees/${employee.id}`}>{employee.employeeNumber}</Link></td>
                <td className="px-4 py-3">{employee.firstName} {employee.lastName}</td>
                <td className="px-4 py-3">{employee.departmentName || '—'}</td>
                <td className="px-4 py-3">{employee.positionTitle || '—'}</td>
                <td className="px-4 py-3">{employee.branchName || '—'}</td>
                <td className="px-4 py-3"><Badge value={employee.employmentStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {employees.data?.data.length === 0 ? <Empty>No employees match this search.</Empty> : null}
      </div>
      {open ? (
        <Modal title="Register employee" onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
            {error ? <div className="sm:col-span-2"><ErrorText>{error}</ErrorText></div> : null}
            <Field label="First name"><input className={controlClass} {...form.register('firstName', { required: true })} /></Field>
            <Field label="Last name"><input className={controlClass} {...form.register('lastName', { required: true })} /></Field>
            <Field label="Work email"><input className={controlClass} {...form.register('workEmail')} /></Field>
            <Field label="Phone"><input className={controlClass} {...form.register('phone')} /></Field>
            <Field label="Branch"><select className={controlClass} {...form.register('branchId', { required: true })}><option value="">Select</option>{branches.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            <Field label="Department"><select className={controlClass} {...form.register('departmentId', { required: true })}><option value="">Select</option>{departments.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            <Field label="Position"><select className={controlClass} {...form.register('positionId', { required: true })}><option value="">Select</option>{positions.data?.data.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
            <Field label="Start date"><input className={controlClass} type="date" {...form.register('assignmentStartDate', { required: true })} /></Field>
            <Field label="Employment type"><select className={controlClass} {...form.register('employmentType', { required: true })}><option value="permanent">Permanent</option><option value="fixed_term">Fixed term</option><option value="temporary">Temporary</option><option value="casual">Casual</option></select></Field>
            {can('employees.view_confidential') ? <Field label="Confidentiality"><select className={controlClass} {...form.register('confidentialityLevel')}><option value="standard">Standard</option><option value="confidential">Confidential</option><option value="restricted">Restricted</option></select></Field> : null}
            {can('payroll.manage') ? (
              <>
                <Field label="Basic salary (GHS per month)"><input className={controlClass} type="number" min="0.01" step="0.01" inputMode="decimal" {...form.register('basicSalary')} /></Field>
                <Field label="Allowances (GHS per month)"><input className={controlClass} type="number" min="0" step="0.01" inputMode="decimal" {...form.register('allowances')} /></Field>
                <p className="sm:col-span-2 -mt-1 text-xs text-slate-500">Optional. You can also set or change the salary later from the employee's page.</p>
              </>
            ) : null}
            <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={create.isPending}>Save employee</Button></div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}

interface Assignment {
  id: number;
  departmentName: string;
  positionTitle: string;
  branchName: string;
  assignmentType: string;
  isPrimary: boolean;
  startDate: string;
  endDate: string | null;
  reason: string | null;
}

interface EmployeeDetail extends EmployeeRow {
  phone: string | null;
  nationalId?: string;
  personalEmail?: string;
  dateOfBirth?: string;
  assignments: Assignment[];
  reportingLines: { id: number; managerName: string; relationshipType: string; isPrimary: boolean; startDate: string; endDate: string | null }[];
}

export function EmployeeDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const employee = useQuery({ queryKey: ['employee', id], queryFn: () => api<{ data: EmployeeDetail }>(`/v1/employees/${id}`) });
  const departments = useQuery({ queryKey: ['department-options'], queryFn: () => api<{ data: Option[] }>('/v1/organisation/departments?pageSize=200') });
  const positions = useQuery({ queryKey: ['position-options'], queryFn: () => api<{ data: Array<Option & { title: string }> }>('/v1/organisation/positions?pageSize=200') });
  const branches = useQuery({ queryKey: ['branch-options'], queryFn: () => api<{ data: Option[] }>('/v1/organisation/branches?pageSize=200') });
  const form = useForm<Record<string, string>>();
  const transfer = useMutation({
    mutationFn: (values: Record<string, string>) => api(`/v1/employees/${id}/transfers`, {
      method: 'POST',
      body: JSON.stringify({
        departmentId: Number(values.departmentId),
        positionId: Number(values.positionId),
        branchId: Number(values.branchId),
        startDate: values.startDate,
        reason: values.reason,
      }),
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['employee', id] }),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'Transfer failed.'),
  });
  const record = employee.data?.data;

  return (
    <section>
      <button className="mb-3 text-sm font-semibold text-pine" onClick={() => navigate('/employees')} type="button">Back to employees</button>
      {employee.isLoading ? <p className="text-sm text-slate-500">Loading employee…</p> : null}
      {employee.isError ? <ErrorText>{employee.error instanceof ApiError ? employee.error.message : 'Employee could not be loaded.'}</ErrorText> : null}
      {record ? (
        <>
          <PageHeader title={`${record.firstName} ${record.lastName}`} description={`${record.employeeNumber} · ${record.positionTitle || 'No current position'} · ${record.departmentName || 'No department'}`} />
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <Info label="Status" value={<Badge value={record.employmentStatus} />} />
            <Info label="Confidentiality" value={<Badge value={record.confidentialityLevel} />} />
            <Info label="Branch" value={record.branchName || '—'} />
            {record.nationalId ? <Info label="National ID" value={record.nationalId} /> : null}
            {record.personalEmail ? <Info label="Personal email" value={record.personalEmail} /> : null}
          </div>
          <h2 className="mb-2 text-lg font-semibold">Assignment history</h2>
          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
                <tr>{['Department', 'Position', 'Branch', 'Type', 'From', 'To'].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
              </thead>
              <tbody>
                {record.assignments.map((assignment) => (
                  <tr key={assignment.id} className="border-t border-line">
                    <td className="px-4 py-3">{assignment.departmentName}</td>
                    <td className="px-4 py-3">{assignment.positionTitle}</td>
                    <td className="px-4 py-3">{assignment.branchName}</td>
                    <td className="px-4 py-3">{assignment.assignmentType}{assignment.isPrimary ? ' · primary' : ''}</td>
                    <td className="px-4 py-3">{String(assignment.startDate).slice(0, 10)}</td>
                    <td className="px-4 py-3">{assignment.endDate ? String(assignment.endDate).slice(0, 10) : 'Current'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {record.assignments.length === 0 ? <Empty>No assignments recorded.</Empty> : null}
          </div>
          <h2 className="mb-2 mt-6 text-lg font-semibold">Reporting lines</h2>
          <ul className="rounded-2xl border border-line bg-white shadow-sm">
            {record.reportingLines.length === 0 ? <li className="px-4 py-3 text-sm text-slate-500">No reporting lines.</li> : null}
            {record.reportingLines.map((line) => (
              <li key={line.id} className="border-t border-line px-4 py-3 text-sm first:border-t-0">
                {line.relationshipType} to {line.managerName} · {String(line.startDate).slice(0, 10)} – {line.endDate ? String(line.endDate).slice(0, 10) : 'current'}
              </li>
            ))}
          </ul>
          {can('payroll.manage') ? <SalarySection employeeId={record.id} /> : null}
          {can('employees.edit') ? (
            <form className="mt-6 grid max-w-3xl gap-3 rounded-2xl border border-line bg-white shadow-sm p-4 sm:grid-cols-2" onSubmit={form.handleSubmit((values) => transfer.mutate(values))}>
              <h2 className="sm:col-span-2 text-lg font-semibold">Transfer</h2>
              <p className="sm:col-span-2 text-sm text-slate-600">The current primary assignment is closed and kept. It is not overwritten.</p>
              {error ? <div className="sm:col-span-2"><ErrorText>{error}</ErrorText></div> : null}
              <Field label="Department"><select className={controlClass} {...form.register('departmentId', { required: true })}><option value="">Select</option>{departments.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
              <Field label="Position"><select className={controlClass} {...form.register('positionId', { required: true })}><option value="">Select</option>{positions.data?.data.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
              <Field label="Branch"><select className={controlClass} {...form.register('branchId', { required: true })}><option value="">Select</option>{branches.data?.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
              <Field label="Start date"><input className={controlClass} type="date" {...form.register('startDate', { required: true })} /></Field>
              <Field label="Reason"><input className={controlClass} {...form.register('reason', { required: true, minLength: 8 })} /></Field>
              <div className="sm:col-span-2"><Button type="submit" disabled={transfer.isPending}>Record transfer</Button></div>
            </form>
          ) : null}
        </>
      ) : null}
    </section>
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
