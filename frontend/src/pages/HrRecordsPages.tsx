import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, DoorOpen, FileClock, FileText, Printer, ShieldCheck, UserX } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Empty, ErrorText, Modal, Tabs } from '../components/ui';
import {
  Attachments, ConfirmDialog, DataTable, FormModal, PageTitle, StatCard, StatusBadge, send, useFarmAction, useFarmQuery, type FieldDef,
} from '../components/FarmKit';
import { notificationTarget } from '../components/Shell';

const day = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : '—');
const words = (value: string | null | undefined) => (value ? value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()) : '—');
const today = () => new Date().toISOString().slice(0, 10);

interface StaffOption { id: number; employeeNumber: string; firstName: string; lastName: string }

/** Current staff for the employee pickers in HR dialogs. */
function useStaff(enabled: boolean) {
  const staff = useQuery({
    queryKey: ['employees', 'picker'],
    enabled,
    queryFn: () => api<{ data: StaffOption[] }>('/v1/employees?pageSize=200&status=current'),
  });
  return (staff.data?.data ?? []).map((item) => ({ value: item.id, label: `${item.firstName} ${item.lastName} (${item.employeeNumber})` }));
}

const contractTypes = [['permanent', 'Permanent'], ['fixed_term', 'Fixed term'], ['temporary', 'Temporary'], ['casual', 'Casual'], ['intern', 'Internship']].map(([value, text]) => ({ value, label: text }));
const letterTypes = ['appointment', 'confirmation', 'promotion', 'transfer', 'warning', 'reference', 'termination', 'other'].map((value) => ({ value, label: words(value) }));

// ---- Contracts & Documents ----------------------------------------------------------------------

interface ContractRow {
  id: number; title: string; contractType: string; startDate: string; endDate: string | null; status: string; notes: string | null;
  endedReason: string | null; daysLeft: number | null; employeeId: number; employeeNumber: string; employeeName: string; department: string | null;
}
interface LetterRow { id: number; employeeId: number; employeeNumber: string; employeeName: string; department: string | null; letterType: string; subject: string; issuedOn: string; issuedBy: string }

export function ContractsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const manage = can('hr.manage');
  const [tab, setTab] = useState<'Contracts' | 'Letters'>('Contracts');
  const [dialog, setDialog] = useState<'contract' | 'letter' | null>(null);
  const [opened, setOpened] = useState<ContractRow | null>(null);
  const [ending, setEnding] = useState<ContractRow | null>(null);
  const contracts = useFarmQuery<ContractRow[]>('/hr/contract-records');
  const letters = useFarmQuery<LetterRow[]>('/hr/letters');
  const staff = useStaff(dialog !== null);
  const addContract = useFarmAction((body: Record<string, unknown>) => send('/hr/contract-records', 'POST', body), { onDone: () => setDialog(null) });
  const addLetter = useFarmAction((body: Record<string, unknown>) => send('/hr/letters', 'POST', body), { onDone: () => setDialog(null) });
  const end = useFarmAction((input: { id: number; reason: string }) => send(`/hr/contract-records/${input.id}/end`, 'POST', { reason: input.reason }), {
    onDone: () => { setEnding(null); setOpened(null); },
  });
  const rows = contracts.data ?? [];
  const active = rows.filter((row) => row.status === 'active');
  const expiring = active.filter((row) => row.daysLeft != null && row.daysLeft <= 60);

  const contractFields: FieldDef[] = [
    { name: 'employeeId', label: 'Employee', type: 'select', required: true, options: staff },
    { name: 'title', label: 'Contract title', required: true, help: 'For example: Fixed-term contract 2027' },
    { name: 'contractType', label: 'Type', type: 'select', required: true, options: contractTypes },
    { name: 'startDate', label: 'Start date', type: 'date', required: true },
    { name: 'endDate', label: 'End date', type: 'date', help: 'Leave blank for an open-ended contract.' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ];
  const letterFields: FieldDef[] = [
    { name: 'employeeId', label: 'Employee', type: 'select', required: true, options: staff },
    { name: 'letterType', label: 'Letter type', type: 'select', required: true, options: letterTypes },
    { name: 'issuedOn', label: 'Date issued', type: 'date', required: true },
    { name: 'subject', label: 'Subject', required: true, wide: true },
    { name: 'body', label: 'Letter text', type: 'textarea', required: true },
  ];

  return (
    <section>
      <PageTitle section="Human resources" title="Contracts & Documents" description="Employment contracts with their end dates, and the letters HR issues. Each one is also kept on the employee's profile."
        action={manage ? (
          <>
            <Button variant="secondary" onClick={() => { addLetter.setError(''); setDialog('letter'); }}>Issue letter</Button>
            <Button onClick={() => { addContract.setError(''); setDialog('contract'); }}>Add contract</Button>
          </>
        ) : null} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active" note="Contracts in force" value={active.length} icon={FileText} />
        <StatCard label="Ending soon" note="Within 60 days" value={expiring.length} icon={FileClock} tone="bg-amber-50 text-amber-700" />
        <StatCard label="Ended" note="Past contracts" value={rows.length - active.length} icon={ShieldCheck} tone="bg-slate-100 text-slate-600" />
        <StatCard label="Letters" note="Issued by HR" value={letters.data?.length ?? 0} icon={FileText} tone="bg-green-50 text-green-700" />
      </div>
      <Tabs tabs={['Contracts', 'Letters'] as const} value={tab} onChange={setTab} />
      {tab === 'Contracts' ? (
        <DataTable rows={rows} loading={contracts.isLoading} error={contracts.error} onRowClick={setOpened}
          search={(row) => `${row.employeeName} ${row.employeeNumber} ${row.title}`}
          filters={[
            { label: 'Status', options: [{ value: 'active', label: 'Active' }, { value: 'ended', label: 'Ended' }, { value: 'expiring', label: 'Ending within 60 days' }], match: (row, value) => (value === 'expiring' ? row.status === 'active' && row.daysLeft != null && row.daysLeft <= 60 : row.status === value) },
            { label: 'Type', options: contractTypes.map((item) => ({ value: item.value, label: item.label })), match: (row, value) => row.contractType === value },
          ]}
          columns={[
            { header: 'Employee', cell: (row) => <span><span className="font-semibold text-ink">{row.employeeName}</span><span className="block text-xs text-slate-500">{row.employeeNumber} · {row.department ?? '—'}</span></span> },
            { header: 'Contract', cell: (row) => row.title },
            { header: 'Type', cell: (row) => words(row.contractType) },
            { header: 'Start', cell: (row) => day(row.startDate), className: 'tabular-nums' },
            { header: 'End', cell: (row) => (row.endDate ? day(row.endDate) : 'Open-ended'), className: 'tabular-nums' },
            {
              header: 'Status',
              cell: (row) => (row.status === 'active' && row.daysLeft != null && row.daysLeft <= 60
                ? <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${row.daysLeft < 0 ? 'bg-[#fbe3e3] text-[#8d2f2f]' : 'bg-[#fdf1d6] text-[#8a5a00]'}`}>{row.daysLeft < 0 ? `Expired ${-row.daysLeft} days ago` : `${row.daysLeft} days left`}</span>
                : <StatusBadge value={row.status} />),
            },
          ]} />
      ) : (
        <DataTable rows={letters.data} loading={letters.isLoading} error={letters.error} onRowClick={(row) => navigate(`/hr/letters/${row.id}`)}
          search={(row) => `${row.employeeName} ${row.employeeNumber} ${row.subject}`}
          filters={[{ label: 'Type', options: letterTypes.map((item) => ({ value: item.value, label: item.label })), match: (row, value) => row.letterType === value }]}
          columns={[
            { header: 'Issued', cell: (row) => day(row.issuedOn), className: 'tabular-nums' },
            { header: 'Employee', cell: (row) => <span><span className="font-semibold text-ink">{row.employeeName}</span><span className="block text-xs text-slate-500">{row.employeeNumber}</span></span> },
            { header: 'Type', cell: (row) => words(row.letterType) },
            { header: 'Subject', cell: (row) => row.subject },
            { header: 'Issued by', cell: (row) => row.issuedBy },
          ]} />
      )}
      {dialog === 'contract' ? (
        <FormModal wide title="Add contract" fields={contractFields} initial={{ startDate: today(), contractType: 'fixed_term' }} submitLabel="Save contract"
          pending={addContract.isPending} error={addContract.error} onClose={() => setDialog(null)} onSubmit={(body) => addContract.mutate(body)} />
      ) : null}
      {dialog === 'letter' ? (
        <FormModal wide title="Issue letter" fields={letterFields} initial={{ issuedOn: today(), letterType: 'confirmation' }} submitLabel="Issue letter"
          note="The letter is printed on your company's letterhead from its own page, and kept on the employee's profile."
          pending={addLetter.isPending} error={addLetter.error} onClose={() => setDialog(null)} onSubmit={(body) => addLetter.mutate(body)} />
      ) : null}
      {opened ? (
        <Modal wide title={opened.title} onClose={() => setOpened(null)}>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            {([
              ['Employee', <Link key="e" className="font-semibold text-pine" to={`/employees/${opened.employeeId}`}>{opened.employeeName}</Link>],
              ['Type', words(opened.contractType)], ['Status', <StatusBadge key="s" value={opened.status} />],
              ['Start', day(opened.startDate)], ['End', opened.endDate ? day(opened.endDate) : 'Open-ended'], ['Department', opened.department ?? '—'],
            ] as Array<[string, ReactNode]>).map(([name, value]) => (
              <div key={name}><dt className="text-slate-500">{name}</dt><dd className="font-semibold text-ink">{value}</dd></div>
            ))}
            {opened.notes ? <div className="sm:col-span-3"><dt className="text-slate-500">Notes</dt><dd>{opened.notes}</dd></div> : null}
            {opened.endedReason ? <div className="sm:col-span-3"><dt className="text-slate-500">Why it ended</dt><dd>{opened.endedReason}</dd></div> : null}
          </dl>
          <div className="mt-5 border-t border-line pt-4">
            <Attachments id={opened.id} canAdd={manage} path={`/hr/contract-records/${opened.id}/documents`} title="Signed copy and attachments" />
          </div>
          {manage && opened.status === 'active' ? (
            <div className="mt-5 flex justify-end"><Button variant="danger" onClick={() => { end.setError(''); setEnding(opened); }}>End contract</Button></div>
          ) : null}
        </Modal>
      ) : null}
      {ending ? (
        <ConfirmDialog danger title="End this contract" message={`${ending.title} for ${ending.employeeName} will be marked as ended today, unless it already has an end date.`}
          confirmLabel="End contract" reasonLabel="Reason" reasonRequired pending={end.isPending} error={end.error}
          onClose={() => setEnding(null)} onConfirm={(reason) => end.mutate({ id: ending.id, reason })} />
      ) : null}
    </section>
  );
}

// ---- Letter (printable) ----------------------------------------------------------------------------

interface Letter { id: number; employeeId: number; employeeNumber: string; employeeName: string; position: string | null; department: string | null; letterType: string; subject: string; body: string; issuedOn: string; issuedBy: string }

export function LetterPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const letter = useFarmQuery<Letter>(`/hr/letters/${id}`);
  if (letter.isLoading) return <p className="text-sm text-slate-500">Loading letter…</p>;
  if (!letter.data) return <ErrorText>The letter could not be loaded.</ErrorText>;
  const row = letter.data;
  const issued = new Date(`${day(row.issuedOn)}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/hr/contracts" className="text-sm font-semibold text-pine">Back to Contracts & Documents</Link>
        <Button onClick={() => window.print()}><Printer size={16} /> Print</Button>
      </div>
      <article className="mx-auto max-w-3xl rounded-2xl border border-line bg-white p-10 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <div className="mb-8 border-b-2 border-navy pb-4">
          <div className="font-display text-2xl font-bold uppercase tracking-wide text-navy">{user?.company?.name ?? 'Company'}</div>
          <div className="text-sm text-slate-500">Human Resources</div>
        </div>
        <p className="text-sm">{issued}</p>
        <p className="mt-4 text-sm">
          <span className="font-semibold">{row.employeeName}</span><br />
          {[row.position, row.department].filter(Boolean).join(', ')}<br />
          Employee no. {row.employeeNumber}
        </p>
        <h1 className="mt-6 text-base font-bold uppercase underline">{row.subject}</h1>
        <div className="mt-4 whitespace-pre-line text-sm leading-relaxed">{row.body}</div>
        <div className="mt-14 text-sm">
          <div className="w-56 border-t border-slate-400 pt-1">For Human Resources</div>
          <div className="text-xs text-slate-500">Issued by {row.issuedBy}</div>
        </div>
      </article>
    </section>
  );
}

// ---- Exit Management ---------------------------------------------------------------------------------

interface ExitRow { employeeId: number; employeeNumber: string; employeeName: string; position: string | null; department: string | null; exitDate: string; reason: string; clearanceStatus: string; recordedBy: string }

export function ExitsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const manage = can('hr.manage');
  const [recording, setRecording] = useState(false);
  const [clearing, setClearing] = useState<ExitRow | null>(null);
  const exits = useFarmQuery<ExitRow[]>('/hr/exits');
  const staff = useStaff(recording);
  const record = useFarmAction((body: Record<string, unknown>) => send(`/hr/employees/${body.employeeId}/actions`, 'POST', {
    type: 'deactivate', effectiveDate: body.effectiveDate, reason: body.reason,
  }), { onDone: () => setRecording(false), extraKeys: [['employees']] });
  const clear = useFarmAction((employeeId: number) => send(`/hr/exits/${employeeId}/clear`, 'POST'), { onDone: () => setClearing(null) });
  const rows = exits.data ?? [];
  const year = String(new Date().getFullYear());
  const thisYear = rows.filter((row) => day(row.exitDate).startsWith(year)).length;
  const pending = rows.filter((row) => row.clearanceStatus === 'pending').length;

  return (
    <section>
      <PageTitle section="Human resources" title="Exit Management" description="Staff who have left, and whether they have been cleared (company property returned, final pay settled, access removed)."
        action={manage ? <Button onClick={() => { record.setError(''); setRecording(true); }}>Record exit</Button> : null} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Awaiting clearance" value={pending} icon={DoorOpen} tone="bg-amber-50 text-amber-700" />
        <StatCard label="Cleared" value={rows.length - pending} icon={ShieldCheck} tone="bg-green-50 text-green-700" />
        <StatCard label={`Exits in ${year}`} value={thisYear} icon={UserX} tone="bg-slate-100 text-slate-600" />
      </div>
      <DataTable rows={rows} loading={exits.isLoading} error={exits.error} rowKey={(row) => row.employeeId}
        onRowClick={(row) => navigate(`/employees/${row.employeeId}`)}
        search={(row) => `${row.employeeName} ${row.employeeNumber} ${row.reason}`}
        filters={[{ label: 'Clearance', options: [{ value: 'pending', label: 'Pending' }, { value: 'cleared', label: 'Cleared' }], match: (row, value) => row.clearanceStatus === value }]}
        columns={[
          { header: 'Employee', cell: (row) => <span><span className="font-semibold text-ink">{row.employeeName}</span><span className="block text-xs text-slate-500">{row.employeeNumber}</span></span> },
          { header: 'Last role', cell: (row) => <span>{row.position ?? '—'}<span className="block text-xs text-slate-500">{row.department ?? '—'}</span></span> },
          { header: 'Last day', cell: (row) => day(row.exitDate), className: 'tabular-nums' },
          { header: 'Reason', cell: (row) => row.reason },
          { header: 'Clearance', cell: (row) => <Badge value={row.clearanceStatus} /> },
          {
            header: 'Action',
            cell: (row) => (manage && row.clearanceStatus === 'pending'
              ? <Button small variant="secondary" onClick={(event) => { event.stopPropagation(); clear.setError(''); setClearing(row); }}>Mark cleared</Button>
              : <span className="text-xs text-slate-500">Recorded by {row.recordedBy}</span>),
          },
        ]} />
      {recording ? (
        <FormModal wide title="Record exit" submitLabel="Record exit" pending={record.isPending} error={record.error} onClose={() => setRecording(false)}
          note="The employee is marked as having left, their assignment ends, and clearance starts as pending."
          fields={[
            { name: 'employeeId', label: 'Employee', type: 'select', required: true, options: staff },
            { name: 'effectiveDate', label: 'Last working day', type: 'date', required: true },
            { name: 'reason', label: 'Reason for leaving', type: 'textarea', required: true },
          ]}
          initial={{ effectiveDate: today() }} onSubmit={(body) => record.mutate(body)} />
      ) : null}
      {clearing ? (
        <ConfirmDialog title="Mark as cleared" confirmLabel="Mark cleared" pending={clear.isPending} error={clear.error}
          message={`Confirm that ${clearing.employeeName} has returned company property, final pay is settled and system access is removed.`}
          onClose={() => setClearing(null)} onConfirm={() => clear.mutate(clearing.employeeId)} />
      ) : null}
    </section>
  );
}

// ---- Notifications -------------------------------------------------------------------------------------

interface NotificationRow { id: number; title: string; body: string | null; notificationType: string; entityType: string | null; entityId: number | null; isRead: boolean; createdAt: string }

export function NotificationsPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [filter, setFilter] = useState<'All' | 'Unread'>('All');
  const notes = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ data: NotificationRow[]; meta: { unread: number } }>('/v1/notifications') });
  const rows = useMemo(() => (notes.data?.data ?? []).filter((row) => filter === 'All' || !row.isRead), [notes.data, filter]);
  const unread = notes.data?.meta.unread ?? 0;
  async function open(row: NotificationRow) {
    if (!row.isRead) await api(`/v1/notifications/${row.id}/read`, { method: 'POST' });
    await client.invalidateQueries({ queryKey: ['notifications'] });
    const target = notificationTarget(row as never);
    if (target) navigate(target);
  }
  async function readAll() {
    await api('/v1/notifications/read-all', { method: 'POST' });
    await client.invalidateQueries({ queryKey: ['notifications'] });
  }
  return (
    <section>
      <PageTitle section="Your account" title="Notifications" description="Approvals waiting for you, decisions on your requests, and other updates. The newest 50 are kept here."
        action={unread > 0 ? <Button variant="secondary" onClick={readAll}><CheckCheck size={16} /> Mark all as read</Button> : null} />
      <Tabs tabs={[{ value: 'All' as const, label: 'All' }, { value: 'Unread' as const, label: `Unread${unread ? ` (${unread})` : ''}` }]} value={filter} onChange={setFilter} />
      {notes.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : null}
      {notes.data && rows.length === 0 ? <Empty>{filter === 'Unread' ? 'You are all caught up.' : 'No notifications yet.'}</Empty> : null}
      <ul className="grid gap-2">
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" onClick={() => open(row)}
              className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left shadow-sm transition-colors hover:border-pine ${row.isRead ? 'border-line bg-white' : 'border-blue-200 bg-blue-50/60'}`}>
              <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${row.isRead ? 'bg-canvas text-slate-500' : 'bg-blue-100 text-blue-700'}`}><Bell size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`text-sm ${row.isRead ? 'font-semibold text-ink' : 'font-bold text-navy'}`}>{row.title}</span>
                  {!row.isRead ? <span className="h-2 w-2 rounded-full bg-blue-600" aria-label="Unread" /> : null}
                </span>
                {row.body ? <span className="mt-0.5 block text-sm text-slate-600">{row.body}</span> : null}
                <span className="mt-1 block text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- HR System Settings ----------------------------------------------------------------------------

interface LeaveTypeRow { id: number; code: string; name: string; daysPerYear: number; paid: boolean; status: string }

export function HrSettingsPage() {
  const { can } = useAuth();
  const manage = can('hr.manage');
  const [editing, setEditing] = useState<LeaveTypeRow | 'new' | null>(null);
  const types = useFarmQuery<LeaveTypeRow[]>('/hr/settings/leave-types');
  const save = useFarmAction((body: Record<string, unknown>) => (editing && editing !== 'new'
    ? send(`/hr/settings/leave-types/${editing.id}`, 'PATCH', body)
    : send('/hr/settings/leave-types', 'POST', body)), { onDone: () => setEditing(null) });
  const fields: FieldDef[] = [
    { name: 'name', label: 'Name', required: true },
    { name: 'daysPerYear', label: 'Days per year', type: 'number', required: true, step: '0.5' },
    ...(editing && editing !== 'new' ? [{ name: 'status', label: 'Status', type: 'select' as const, required: true, options: [{ value: 'active', label: 'In use' }, { value: 'inactive', label: 'Retired' }] }] : []),
    { name: 'paid', label: 'Paid leave (counts against a yearly balance)', type: 'checkbox' },
  ];
  return (
    <section>
      <PageTitle section="Human resources" title="System Settings" description="How HR works in your company. Changes apply from the next leave request; past records keep what was set when they were made." />
      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-navy">Leave types</h2>
            <p className="text-sm text-slate-500">The kinds of leave staff can apply for, and how many days each gives per year.</p>
          </div>
          {manage ? <Button onClick={() => { save.setError(''); setEditing('new'); }}>Add leave type</Button> : null}
        </div>
        <DataTable rows={types.data} loading={types.isLoading} error={types.error} onRowClick={manage ? (row) => { save.setError(''); setEditing(row); } : undefined}
          columns={[
            { header: 'Name', cell: (row) => <span className="font-semibold text-ink">{row.name}</span> },
            { header: 'Code', cell: (row) => <span className="font-mono text-xs">{row.code}</span> },
            { header: 'Days per year', cell: (row) => row.daysPerYear, className: 'tabular-nums' },
            { header: 'Paid', cell: (row) => (row.paid ? 'Yes' : 'No') },
            { header: 'Status', cell: (row) => <Badge value={row.status === 'active' ? 'active' : 'inactive'} /> },
          ]} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {can('approvals.configure') ? <Link to="/approvals/workflows" className="rounded-2xl border border-line bg-white p-5 shadow-sm transition hover:border-pine">
          <div className="font-display text-base font-semibold text-navy">Approval routes</div>
          <p className="mt-1 text-sm text-slate-500">Who approves leave, recruitment and payroll, and in what order. Set by the system administrator.</p>
        </Link> : null}
        <Link to="/hr/lifecycle" className="rounded-2xl border border-line bg-white p-5 shadow-sm transition hover:border-pine">
          <div className="font-display text-base font-semibold text-navy">Onboarding, training and discipline records</div>
          <p className="mt-1 text-sm text-slate-500">The employee lifecycle register, until these get their own pages.</p>
        </Link>
      </div>
      {editing ? (
        <FormModal title={editing === 'new' ? 'Add leave type' : `Edit ${editing.name}`} fields={fields} submitLabel="Save"
          initial={editing === 'new' ? { paid: true, daysPerYear: 0 } : { name: editing.name, daysPerYear: editing.daysPerYear, paid: editing.paid, status: editing.status }}
          pending={save.isPending} error={save.error} onClose={() => setEditing(null)} onSubmit={(body) => save.mutate(body)} />
      ) : null}
    </section>
  );
}
