import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, controlClass, ErrorText, Field, PageHeader } from '../components/ui';

function message(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The request failed.';
}

interface AttendanceRow { id: number; employeeName: string; workDate: string; status: string; checkIn: string | null; checkOut: string | null }
interface Named { id: number; name?: string; title?: string; code: string }
interface EmployeeOption { id: number; employeeNumber: string; firstName: string; lastName: string }

function useOrgOptions(enabled: boolean) {
  const departments = useQuery({ queryKey: ['department-options'], queryFn: () => api<{ data: Named[] }>('/v1/organisation/departments?pageSize=200'), enabled });
  const positions = useQuery({ queryKey: ['position-options'], queryFn: () => api<{ data: Named[] }>('/v1/organisation/positions?pageSize=200'), enabled });
  const branches = useQuery({ queryKey: ['branch-options'], queryFn: () => api<{ data: Named[] }>('/v1/organisation/branches?pageSize=200'), enabled });
  return { departments: departments.data?.data ?? [], positions: positions.data?.data ?? [], branches: branches.data?.data ?? [] };
}

function useEmployees(enabled: boolean) {
  return useQuery({
    queryKey: ['employee-options'],
    queryFn: () => api<{ data: EmployeeOption[] }>('/v1/employees?pageSize=200&status=current'),
    enabled,
  });
}

export function AttendancePage() {
  const { can } = useAuth();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const rows = useQuery({ queryKey: ['attendance'], queryFn: () => api<{ data: AttendanceRow[] }>('/v1/hr/attendance') });
  const employees = useEmployees(can('hr.manage'));
  const form = useForm<{ employeeId: string; workDate: string; status: 'present' | 'absent' | 'leave' | 'off'; notes: string }>({ defaultValues: { status: 'present', employeeId: '' } });
  const checkIn = useMutation({
    mutationFn: () => api('/v1/hr/attendance/check-in', { method: 'POST' }),
    onSuccess: async () => {
      setError('');
      await client.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (reason) => setError(message(reason)),
  });
  const record = useMutation({
    mutationFn: (values: { employeeId: string; workDate: string; status: string; notes: string }) => api('/v1/hr/attendance', {
      method: 'POST',
      body: JSON.stringify({
        workDate: values.workDate,
        status: values.status,
        notes: values.notes || null,
        employeeId: values.employeeId ? Number(values.employeeId) : undefined,
      }),
    }),
    onSuccess: async () => {
      setError('');
      form.reset({ status: 'present', workDate: '', notes: '', employeeId: '' });
      await client.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (reason) => setError(message(reason)),
  });

  return (
    <section>
      <PageHeader title="Attendance" description="Record your own day, or maintain the register when your role includes HR management." action={can('attendance.self') ? <Button onClick={() => checkIn.mutate()} disabled={checkIn.isPending}>Check in or out</Button> : undefined} />
      {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
      {can('hr.manage') ? (
        <form className="mb-5 grid gap-3 rounded-2xl border border-line bg-white shadow-sm p-4 md:grid-cols-5" onSubmit={form.handleSubmit((values) => record.mutate(values))}>
          <Field label="Employee">
            <select className={controlClass} {...form.register('employeeId')}>
              <option value="">My own record</option>
              {(employees.data?.data ?? []).map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} · {employee.firstName} {employee.lastName}</option>)}
            </select>
          </Field>
          <Field label="Date"><input className={controlClass} type="date" {...form.register('workDate', { required: true })} /></Field>
          <Field label="Status">
            <select className={controlClass} {...form.register('status')}>
              {['present', 'absent', 'leave', 'off'].map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
          <Field label="Notes"><input className={controlClass} {...form.register('notes')} /></Field>
          <div className="flex items-end"><Button type="submit">Save attendance</Button></div>
        </form>
      ) : null}
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-canvas text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Employee', 'Date', 'Status', 'In', 'Out'].map((header) => <th key={header} className="px-4 py-3">{header}</th>)}</tr>
          </thead>
          <tbody>
            {(rows.data?.data ?? []).map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-4 py-3">{row.employeeName}</td>
                <td className="px-4 py-3">{row.workDate}</td>
                <td className="px-4 py-3"><Badge value={row.status} /></td>
                <td className="px-4 py-3">{row.checkIn ?? '—'}</td>
                <td className="px-4 py-3">{row.checkOut ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.data && rows.data.data.length === 0 ? <div className="px-4 py-8 text-sm text-slate-500">No attendance recorded.</div> : null}
      </div>
    </section>
  );
}

interface Lifecycle {
  contracts: { id: number; contractType: string; startDate: string; endDate: string | null; status: string }[];
  promotions: { id: number; effectiveDate: string; reason: string }[];
  training: { id: number; courseName: string; status: string }[];
  onboarding: { id: number; title: string; completedAt: string | null }[];
  exit: { exitDate: string; reason: string; clearanceStatus: string } | null;
  disciplinary: { id: number; incidentDate: string; category: string; status: string }[];
  appraisals: { id: number; periodEnd: string; rating: number; summary: string }[];
}

export function LifecyclePage() {
  const { can } = useAuth();
  const client = useQueryClient();
  const [employeeId, setEmployeeId] = useState('');
  const [error, setError] = useState('');
  const employees = useEmployees(can('employees.view'));
  const org = useOrgOptions(can('hr.manage'));
  const lifecycle = useQuery({
    queryKey: ['lifecycle', employeeId],
    queryFn: () => api<{ data: Lifecycle }>(`/v1/hr/employees/${employeeId}/lifecycle`),
    enabled: employeeId !== '',
  });
  const id = Number(employeeId);
  const invalidate = async () => {
    await client.invalidateQueries({ queryKey: ['lifecycle', employeeId] });
  };
  const promotion = useForm<{ departmentId: string; positionId: string; branchId: string; effectiveDate: string; reason: string }>();
  const exitForm = useForm<{ exitDate: string; reason: string }>();
  const promote = useMutation({
    mutationFn: (values: { departmentId: string; positionId: string; branchId: string; effectiveDate: string; reason: string }) => api('/v1/hr/promotions', {
      method: 'POST',
      body: JSON.stringify({ employeeId: id, departmentId: Number(values.departmentId), positionId: Number(values.positionId), branchId: Number(values.branchId), effectiveDate: values.effectiveDate, reason: values.reason }),
    }),
    onSuccess: async () => { setError(''); promotion.reset(); await invalidate(); },
    onError: (reason) => setError(message(reason)),
  });
  const exit = useMutation({
    mutationFn: (values: { exitDate: string; reason: string }) => api('/v1/hr/exits', { method: 'POST', body: JSON.stringify({ employeeId: id, ...values }) }),
    onSuccess: async () => { setError(''); exitForm.reset(); await invalidate(); },
    onError: (reason) => setError(message(reason)),
  });
  const record = lifecycle.data?.data;

  return (
    <section>
      <PageHeader title="Employee lifecycle" description="Promotions keep the previous assignment. An exit closes the open assignment, reporting line, and employment record." />
      {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
      <Field label="Employee">
        <select className={`${controlClass} max-w-md`} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
          <option value="">Select</option>
          {(employees.data?.data ?? []).map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeNumber} · {employee.firstName} {employee.lastName}</option>)}
        </select>
      </Field>
      {record ? (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <article className="rounded-2xl border border-line bg-white shadow-sm p-4 text-sm">
            <h2 className="mb-2 font-semibold">Promotions</h2>
            {record.promotions.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.promotions.map((item) => <p key={item.id}>{item.effectiveDate} · {item.reason}</p>)}
            <h2 className="mb-2 mt-4 font-semibold">Training</h2>
            {record.training.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.training.map((item) => <p key={item.id}>{item.courseName} · {item.status}</p>)}
            <h2 className="mb-2 mt-4 font-semibold">Onboarding</h2>
            {record.onboarding.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.onboarding.map((item) => <p key={item.id}>{item.title}{item.completedAt ? ' · complete' : ''}</p>)}
            <h2 className="mb-2 mt-4 font-semibold">Contracts</h2>
            {record.contracts.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.contracts.map((item) => <p key={item.id}>{item.contractType} from {item.startDate}</p>)}
            {record.exit ? <p className="mt-4">Exit {record.exit.exitDate} · clearance {record.exit.clearanceStatus}</p> : null}
          </article>
          {can('hr.view_confidential') ? (
            <article className="rounded-2xl border border-line bg-white shadow-sm p-4 text-sm">
              <h2 className="mb-2 font-semibold">Appraisals</h2>
              {record.appraisals.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.appraisals.map((item) => <p key={item.id}>{item.periodEnd} · rating {item.rating}</p>)}
              <h2 className="mb-2 mt-4 font-semibold">Disciplinary records</h2>
              {record.disciplinary.length === 0 ? <p className="text-slate-500">None recorded.</p> : record.disciplinary.map((item) => <p key={item.id}>{item.incidentDate} · {item.category}</p>)}
            </article>
          ) : null}
          {can('hr.manage') ? (
            <form className="rounded-2xl border border-line bg-white shadow-sm p-4" onSubmit={promotion.handleSubmit((values) => promote.mutate(values))}>
              <h2 className="mb-3 font-semibold">Promotion or transfer</h2>
              <div className="grid gap-3">
                <Field label="Department"><select className={controlClass} {...promotion.register('departmentId', { required: true })}><option value="">Select</option>{org.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
                <Field label="Position"><select className={controlClass} {...promotion.register('positionId', { required: true })}><option value="">Select</option>{org.positions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
                <Field label="Branch"><select className={controlClass} {...promotion.register('branchId', { required: true })}><option value="">Select</option>{org.branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
                <Field label="Effective date"><input className={controlClass} type="date" {...promotion.register('effectiveDate', { required: true })} /></Field>
                <Field label="Reason"><input className={controlClass} {...promotion.register('reason', { required: true, minLength: 8 })} /></Field>
                <Button type="submit">Record promotion</Button>
              </div>
            </form>
          ) : null}
          {can('hr.manage') ? (
            <form className="rounded-2xl border border-line bg-white shadow-sm p-4" onSubmit={exitForm.handleSubmit((values) => exit.mutate(values))}>
              <h2 className="mb-3 font-semibold">Exit</h2>
              <div className="grid gap-3">
                <Field label="Exit date"><input className={controlClass} type="date" {...exitForm.register('exitDate', { required: true })} /></Field>
                <Field label="Reason"><input className={controlClass} {...exitForm.register('reason', { required: true, minLength: 8 })} /></Field>
                <Button type="submit" variant="danger">Record exit</Button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

