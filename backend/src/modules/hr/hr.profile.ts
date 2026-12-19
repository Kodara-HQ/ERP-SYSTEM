import type { RowDataPacket } from '../../database/rows';
import { pool } from '../../database/pool';
import { execute, query, queryOne, scalar, withTransaction, type Db } from '../../database/query';
import { writeAudit } from '../../services/auditService';
import { hasPermission } from '../../services/access';
import { requireCompanyId } from '../../services/companyContext';
import { documentContent, listDocuments, storeDocument } from '../../services/documents';
import { getEmployee, transferEmployee, updateEmployee } from '../employees/employees.service';
import { assertEmployeeAccess, leaveBalances, promoteEmployee, recordExit } from './hr.service';
import { insertCompensation } from '../payroll/payroll.service';
import type { AuthContext } from '../../types/auth';
import { HttpError, notFound } from '../../utils/httpError';
import { todayIso } from '../../utils/pagination';

type Actor = { userId: number; ipAddress: string | null; userAgent: string | null };

const day = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));

export type EventType = 'hired' | 'promoted' | 'transferred' | 'suspended' | 'reinstated' | 'deactivated' | 'updated' | 'contract' | 'letter';

/** One line in the employee's history tab. History is only ever added to. */
export async function recordEvent(db: Db, input: { employeeId: number; type: EventType; title: string; effectiveDate: string; description?: string | null; userId: number }) {
  await execute(
    db,
    `INSERT INTO employee_events (employee_id, event_type, title, effective_date, description, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    [input.employeeId, input.type, input.title, input.effectiveDate, input.description ?? null, input.userId],
  );
}

/** Who may see salary figures: the people who prepare payroll or check it. */
export function seesSalary(auth: AuthContext): boolean {
  return ['payroll.manage', 'payroll.view', 'payroll.verify'].some((code) => hasPermission(auth, code));
}

/** Everything on the employee profile beyond the core record: personal details, skills, history, leave and documents. */
export async function employeeProfile(auth: AuthContext, id: number) {
  const employee = await getEmployee(auth, id);
  const row = await queryOne<RowDataPacket>(pool, 'SELECT * FROM employees WHERE id = ?', [id]);
  if (!row) throw notFound('Employee');
  const own = auth.employeeId === id;
  const hr = hasPermission(auth, 'hr.view') || hasPermission(auth, 'hr.manage');
  const [qualifications, events, contracts, letters, salary] = await Promise.all([
    query<RowDataPacket[]>(pool, 'SELECT * FROM employee_qualifications WHERE employee_id = ? ORDER BY kind, id', [id]),
    query<RowDataPacket[]>(
      pool,
      `SELECT ev.*, u.username FROM employee_events ev JOIN users u ON u.id = ev.created_by WHERE ev.employee_id = ? ORDER BY ev.effective_date DESC, ev.id DESC`,
      [id],
    ),
    own || hr ? query<RowDataPacket[]>(pool, 'SELECT * FROM employment_contracts WHERE employee_id = ? ORDER BY start_date DESC', [id]) : Promise.resolve([]),
    own || hr ? query<RowDataPacket[]>(pool, 'SELECT id, letter_type, subject, issued_on FROM hr_letters WHERE employee_id = ? ORDER BY issued_on DESC, id DESC', [id]) : Promise.resolve([]),
    seesSalary(auth)
      ? queryOne<RowDataPacket>(pool, `SELECT basic_salary, allowances, deductions, effective_from FROM employee_compensation WHERE employee_id = ? AND status = 'active'`, [id])
      : Promise.resolve(null),
  ]);
  const balances = own || hr ? await leaveBalances(auth, id).catch(() => []) : [];
  const supervisor = employee.assignments.find((item) => item.isPrimary && !item.endDate)?.supervisorName ?? null;
  const named = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const manager = named(employee.reportingLines.find((line) => line.isPrimary && !line.endDate)?.managerName) ?? named(supervisor);
  const current = employee.assignments.find((item) => item.isPrimary && !item.endDate);
  const assignmentHistory = employee.assignments.map((item) => ({
    id: `assignment-${item.id}`,
    type: 'assignment',
    title: `${item.positionTitle}, ${item.departmentName}`,
    effectiveDate: day(item.startDate),
    description: [item.branchName, item.reason].filter(Boolean).join(' · ') || null,
    by: null as string | null,
  }));
  return {
    ...employee,
    address: row.address ?? null,
    city: row.city ?? null,
    emergencyName: row.emergency_name ?? null,
    emergencyPhone: row.emergency_phone ?? null,
    nextOfKinName: row.next_of_kin_name ?? null,
    nextOfKinPhone: row.next_of_kin_phone ?? null,
    probationEndDate: day(row.probation_end_date),
    otherPhone: row.other_phone ?? null,
    region: row.region ?? null,
    emergencyRelationship: row.emergency_relationship ?? null,
    nextOfKinRelationship: row.next_of_kin_relationship ?? null,
    ssnitNumber: own || seesSalary(auth) || hasPermission(auth, 'employees.view_confidential') ? row.ssnit_number ?? null : null,
    tinNumber: own || seesSalary(auth) || hasPermission(auth, 'employees.view_confidential') ? row.tin_number ?? null : null,
    hireDate: day(row.hire_date),
    gender: own || hasPermission(auth, 'employees.view_confidential') ? row.gender ?? null : null,
    dateOfBirth: own || hasPermission(auth, 'employees.view_confidential') ? day(row.date_of_birth) : null,
    hasPhoto: row.photo_document_id != null,
    employmentType: employee.employmentRecords.find((item) => item.status === 'active')?.employmentType ?? null,
    locationName: current?.locationName ?? null,
    manager,
    qualifications: qualifications.map((item) => ({
      id: Number(item.id), kind: String(item.kind), title: String(item.title), institution: item.institution ?? null,
      level: item.level ?? null, yearCompleted: item.year_completed == null ? null : Number(item.year_completed),
    })),
    history: [
      ...events.map((item) => ({
        id: `event-${item.id}`, type: String(item.event_type), title: String(item.title), effectiveDate: day(item.effective_date),
        description: item.description ?? null, by: String(item.username),
      })),
      ...assignmentHistory,
      ...(row.hire_date ? [{ id: 'hired', type: 'hired', title: 'Joined the company', effectiveDate: day(row.hire_date), description: null, by: null }] : []),
    ].sort((left, right) => String(right.effectiveDate).localeCompare(String(left.effectiveDate))),
    leaveBalances: balances,
    contracts: contracts.map(presentContractRow),
    letters: letters.map((item) => ({ id: Number(item.id), letterType: String(item.letter_type), subject: String(item.subject), issuedOn: day(item.issued_on) })),
    salary: salary
      ? { basicSalary: Number(salary.basic_salary), allowances: Number(salary.allowances), deductions: Number(salary.deductions), effectiveFrom: day(salary.effective_from) }
      : null,
    canSeeSalary: seesSalary(auth),
  };
}

function presentContractRow(item: RowDataPacket) {
  const end = day(item.end_date);
  const daysLeft = end ? Math.ceil((Date.parse(end) - Date.parse(todayIso())) / 86_400_000) : null;
  return {
    id: Number(item.id),
    title: item.title ? String(item.title) : `${String(item.contract_type).replace('_', ' ')} contract`,
    contractType: String(item.contract_type),
    startDate: day(item.start_date),
    endDate: end,
    status: String(item.status),
    notes: item.notes ?? null,
    endedReason: item.ended_reason ?? null,
    daysLeft,
  };
}

export async function addQualification(auth: AuthContext, employeeId: number, input: { kind: string; title: string; institution?: string | null; level?: string | null; yearCompleted?: number | null }) {
  if (auth.employeeId !== employeeId) await assertEmployeeAccess(auth, employeeId, true);
  const result = await execute(
    pool,
    `INSERT INTO employee_qualifications (employee_id, kind, title, institution, level, year_completed, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [employeeId, input.kind, input.title, input.institution ?? null, input.level ?? null, input.yearCompleted ?? null, auth.userId],
  );
  return { id: result.insertId };
}

export async function removeQualification(auth: AuthContext, employeeId: number, qualificationId: number) {
  if (auth.employeeId !== employeeId) await assertEmployeeAccess(auth, employeeId, true);
  const result = await execute(pool, 'DELETE FROM employee_qualifications WHERE id = ? AND employee_id = ?', [qualificationId, employeeId]);
  if (result.affectedRows === 0) throw notFound('Qualification');
  return { id: qualificationId, removed: true };
}

export type EmployeeActionInput = {
  type: 'promote' | 'transfer' | 'suspend' | 'reinstate' | 'deactivate';
  departmentId?: number;
  positionId?: number;
  branchId?: number;
  effectiveDate: string;
  reason: string;
  basicSalary?: number;
};

/** Promote, transfer, suspend, reinstate or deactivate an employee. Each one is kept in the employee's history. */
export async function employeeAction(auth: AuthContext, employeeId: number, input: EmployeeActionInput, actor: Actor) {
  await assertEmployeeAccess(auth, employeeId, true);
  const employee = await getEmployee(auth, employeeId);
  const current = employee.assignments.find((item) => item.isPrimary && !item.endDate);
  const status = String(employee.employmentStatus);
  if (status === 'exited' && input.type !== 'reinstate') {
    throw new HttpError(409, 'This employee has left the company.', 'EMPLOYEE_EXITED');
  }
  const placement = {
    departmentId: input.departmentId ?? current?.departmentId,
    positionId: input.positionId ?? current?.positionId,
    branchId: input.branchId ?? current?.branchId,
  };
  if (input.type === 'promote' || input.type === 'transfer') {
    if (!placement.departmentId || !placement.positionId || !placement.branchId) {
      throw new HttpError(422, 'Choose the department, position and branch.', 'PLACEMENT_REQUIRED');
    }
    if (current && placement.departmentId === current.departmentId && placement.positionId === current.positionId && placement.branchId === current.branchId) {
      throw new HttpError(422, 'Choose a different position, department or branch.', 'NO_CHANGE');
    }
  }
  let title = '';
  if (input.type === 'promote') {
    await promoteEmployee(auth, { employeeId, departmentId: placement.departmentId!, positionId: placement.positionId!, branchId: placement.branchId!, effectiveDate: input.effectiveDate, reason: input.reason }, actor);
    const position = await queryOne<RowDataPacket>(pool, 'SELECT title FROM positions WHERE id = ?', [placement.positionId]);
    title = `Promoted to ${String(position?.title ?? 'a new position')}`;
    if (input.basicSalary != null) {
      if (!hasPermission(auth, 'payroll.manage')) throw new HttpError(403, 'Only payroll can change a salary.', 'FORBIDDEN');
      const companyId = await requireCompanyId(pool);
      const previous = await queryOne<RowDataPacket>(pool, `SELECT allowances, deductions FROM employee_compensation WHERE employee_id = ? AND status = 'active'`, [employeeId]);
      await withTransaction((connection) => insertCompensation(connection, companyId, {
        employeeId, effectiveFrom: input.effectiveDate, basicSalary: input.basicSalary!,
        allowances: Number(previous?.allowances ?? 0), deductions: Number(previous?.deductions ?? 0), notes: `Promotion: ${input.reason}`,
      }, actor));
    }
  } else if (input.type === 'transfer') {
    await transferEmployee(auth, employeeId, { ...placement as { departmentId: number; positionId: number; branchId: number }, startDate: input.effectiveDate, reason: input.reason, assignmentType: 'substantive', isPrimary: true }, actor);
    const department = await queryOne<RowDataPacket>(pool, 'SELECT name FROM departments WHERE id = ?', [placement.departmentId]);
    title = `Transferred to ${String(department?.name ?? 'a new department')}`;
  } else if (input.type === 'suspend') {
    if (status === 'suspended') throw new HttpError(409, 'This employee is already suspended.', 'ALREADY_SUSPENDED');
    await updateEmployee(auth, employeeId, { employmentStatus: 'suspended' }, actor);
    title = 'Suspended';
  } else if (input.type === 'reinstate') {
    if (status !== 'suspended') throw new HttpError(409, 'Only a suspended employee can be reinstated.', 'NOT_SUSPENDED');
    await updateEmployee(auth, employeeId, { employmentStatus: 'active' }, actor);
    title = 'Reinstated';
  } else {
    await recordExit(auth, { employeeId, exitDate: input.effectiveDate, reason: input.reason }, actor);
    title = 'Deactivated (left the company)';
  }
  const eventType: Record<EmployeeActionInput['type'], EventType> = { promote: 'promoted', transfer: 'transferred', suspend: 'suspended', reinstate: 'reinstated', deactivate: 'deactivated' };
  await recordEvent(pool, { employeeId, type: eventType[input.type], title, effectiveDate: input.effectiveDate, description: input.reason, userId: auth.userId });
  return employeeProfile(auth, employeeId);
}

// ---- Photo and documents ----------------------------------------------------------------------

export async function savePhoto(auth: AuthContext, employeeId: number, input: { fileName: string; contentType: string; contentBase64: string }) {
  if (auth.employeeId !== employeeId) await assertEmployeeAccess(auth, employeeId, true);
  if (!['image/png', 'image/jpeg'].includes(input.contentType.toLowerCase())) {
    throw new HttpError(422, 'Choose a JPEG or PNG picture.', 'INVALID_PHOTO');
  }
  const companyId = await requireCompanyId(pool);
  return withTransaction(async (connection) => {
    const stored = await storeDocument(connection, { companyId, entityType: 'employee_photo', entityId: employeeId, ...input, userId: auth.userId });
    await execute(connection, 'UPDATE employees SET photo_document_id = ? WHERE id = ?', [stored.id, employeeId]);
    return { id: stored.id };
  });
}

export async function photoContent(auth: AuthContext, employeeId: number) {
  await getEmployee(auth, employeeId);
  const row = await queryOne<RowDataPacket>(pool, 'SELECT photo_document_id FROM employees WHERE id = ?', [employeeId]);
  if (!row?.photo_document_id) throw notFound('Photo');
  return documentContent(pool, Number(row.photo_document_id), [{ type: 'employee_photo', id: employeeId }]);
}

async function assertDocumentReader(auth: AuthContext, employeeId: number) {
  if (auth.employeeId === employeeId) return;
  await assertEmployeeAccess(auth, employeeId, false);
}

export async function employeeDocuments(auth: AuthContext, employeeId: number) {
  await assertDocumentReader(auth, employeeId);
  const contracts = await query<RowDataPacket[]>(pool, 'SELECT id FROM employment_contracts WHERE employee_id = ?', [employeeId]);
  return listDocuments(pool, [{ type: 'employee', id: employeeId }, ...contracts.map((item) => ({ type: 'employment_contract', id: Number(item.id) }))]);
}

export async function addEmployeeDocument(auth: AuthContext, employeeId: number, input: { fileName: string; contentType: string; contentBase64: string; description?: string | null }) {
  await assertEmployeeAccess(auth, employeeId, true);
  const companyId = await requireCompanyId(pool);
  return storeDocument(pool, { companyId, entityType: 'employee', entityId: employeeId, ...input, userId: auth.userId });
}

export async function employeeDocumentContent(auth: AuthContext, employeeId: number, documentId: number) {
  await assertDocumentReader(auth, employeeId);
  const contracts = await query<RowDataPacket[]>(pool, 'SELECT id FROM employment_contracts WHERE employee_id = ?', [employeeId]);
  return documentContent(pool, documentId, [{ type: 'employee', id: employeeId }, ...contracts.map((item) => ({ type: 'employment_contract', id: Number(item.id) }))]);
}

// ---- Contracts and letters -------------------------------------------------------------------

const employeeJoin = `JOIN employees e ON e.id = x.employee_id
  LEFT JOIN employee_assignments ea ON ea.employee_id = e.id AND ea.is_primary = 1 AND ea.end_date IS NULL
  LEFT JOIN departments d ON d.id = ea.department_id`;

export async function listContracts() {
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT x.*, e.employee_number, e.first_name, e.last_name, d.name AS department_name
     FROM employment_contracts x ${employeeJoin}
     WHERE e.deleted_at IS NULL
     ORDER BY CASE WHEN x.status = 'active' AND x.end_date IS NOT NULL THEN 0 ELSE 1 END, x.end_date, x.start_date DESC`,
  );
  return rows.map((row) => ({
    ...presentContractRow(row),
    employeeId: Number(row.employee_id),
    employeeNumber: String(row.employee_number),
    employeeName: `${row.first_name} ${row.last_name}`,
    department: row.department_name ?? null,
  }));
}

export async function createContract(auth: AuthContext, input: { employeeId: number; title: string; contractType: string; startDate: string; endDate?: string | null; notes?: string | null }, actor: Actor) {
  await assertEmployeeAccess(auth, input.employeeId, true);
  if (input.endDate && input.endDate < input.startDate) throw new HttpError(422, 'The end date must be after the start date.', 'INVALID_DATES');
  return withTransaction(async (connection) => {
    const result = await execute(
      connection,
      `INSERT INTO employment_contracts (employee_id, title, contract_type, start_date, end_date, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.employeeId, input.title, input.contractType, input.startDate, input.endDate ?? null, input.notes ?? null, auth.userId],
    );
    await recordEvent(connection, { employeeId: input.employeeId, type: 'contract', title: `Contract: ${input.title}`, effectiveDate: input.startDate, description: input.endDate ? `Until ${input.endDate}` : 'Open-ended', userId: auth.userId });
    await writeAudit(connection, { userId: actor.userId, action: 'hr.contract', module: 'hr', entityType: 'employment_contract', entityId: result.insertId, newValue: input, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
    return { id: result.insertId };
  });
}

export async function endContract(auth: AuthContext, id: number, reason: string, actor: Actor) {
  const row = await queryOne<RowDataPacket>(pool, 'SELECT employee_id, status FROM employment_contracts WHERE id = ?', [id]);
  if (!row) throw notFound('Contract');
  await assertEmployeeAccess(auth, Number(row.employee_id), true);
  if (row.status !== 'active') throw new HttpError(409, 'This contract has already ended.', 'CONTRACT_ENDED');
  await execute(pool, `UPDATE employment_contracts SET status = 'ended', ended_reason = ?, end_date = COALESCE(end_date, ?) WHERE id = ?`, [reason, todayIso(), id]);
  await writeAudit(pool, { userId: actor.userId, action: 'hr.contract_end', module: 'hr', entityType: 'employment_contract', entityId: id, newValue: { reason }, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
  return { id, status: 'ended' };
}

export async function addContractDocument(auth: AuthContext, contractId: number, input: { fileName: string; contentType: string; contentBase64: string }) {
  const row = await queryOne<RowDataPacket>(pool, 'SELECT employee_id FROM employment_contracts WHERE id = ?', [contractId]);
  if (!row) throw notFound('Contract');
  await assertEmployeeAccess(auth, Number(row.employee_id), true);
  const companyId = await requireCompanyId(pool);
  return storeDocument(pool, { companyId, entityType: 'employment_contract', entityId: contractId, ...input, userId: auth.userId });
}

async function contractOwner(auth: AuthContext, contractId: number) {
  const row = await queryOne<RowDataPacket>(pool, 'SELECT employee_id FROM employment_contracts WHERE id = ?', [contractId]);
  if (!row) throw notFound('Contract');
  await assertDocumentReader(auth, Number(row.employee_id));
}

export async function contractDocuments(auth: AuthContext, contractId: number) {
  await contractOwner(auth, contractId);
  return listDocuments(pool, [{ type: 'employment_contract', id: contractId }]);
}

export async function contractDocumentContent(auth: AuthContext, contractId: number, documentId: number) {
  await contractOwner(auth, contractId);
  return documentContent(pool, documentId, [{ type: 'employment_contract', id: contractId }]);
}

export async function listLetters() {
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT x.id, x.employee_id, x.letter_type, x.subject, x.issued_on, e.employee_number, e.first_name, e.last_name, d.name AS department_name, u.username
     FROM hr_letters x ${employeeJoin} JOIN users u ON u.id = x.created_by
     WHERE e.deleted_at IS NULL ORDER BY x.issued_on DESC, x.id DESC`,
  );
  return rows.map((row) => ({
    id: Number(row.id), employeeId: Number(row.employee_id), employeeNumber: String(row.employee_number), employeeName: `${row.first_name} ${row.last_name}`,
    department: row.department_name ?? null, letterType: String(row.letter_type), subject: String(row.subject), issuedOn: day(row.issued_on), issuedBy: String(row.username),
  }));
}

export async function createLetter(auth: AuthContext, input: { employeeId: number; letterType: string; subject: string; body: string; issuedOn: string }, actor: Actor) {
  await assertEmployeeAccess(auth, input.employeeId, true);
  return withTransaction(async (connection) => {
    const result = await execute(
      connection,
      `INSERT INTO hr_letters (employee_id, letter_type, subject, body, issued_on, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
      [input.employeeId, input.letterType, input.subject, input.body, input.issuedOn, auth.userId],
    );
    await recordEvent(connection, { employeeId: input.employeeId, type: 'letter', title: `Letter issued: ${input.subject}`, effectiveDate: input.issuedOn, userId: auth.userId });
    await writeAudit(connection, { userId: actor.userId, action: 'hr.letter', module: 'hr', entityType: 'hr_letter', entityId: result.insertId, newValue: { employeeId: input.employeeId, subject: input.subject }, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
    return { id: result.insertId };
  });
}

/** A letter with the details needed to print it on the company's letterhead. */
export async function getLetter(auth: AuthContext, id: number) {
  const row = await queryOne<RowDataPacket>(
    pool,
    `SELECT x.*, e.employee_number, e.first_name, e.last_name, p.title AS position_title, d.name AS department_name, u.username
     FROM hr_letters x JOIN employees e ON e.id = x.employee_id
     LEFT JOIN employee_assignments ea ON ea.employee_id = e.id AND ea.is_primary = 1 AND ea.end_date IS NULL
     LEFT JOIN positions p ON p.id = ea.position_id LEFT JOIN departments d ON d.id = ea.department_id
     JOIN users u ON u.id = x.created_by WHERE x.id = ?`,
    [id],
  );
  if (!row) throw notFound('Letter');
  if (auth.employeeId !== Number(row.employee_id)) await assertEmployeeAccess(auth, Number(row.employee_id), false);
  return {
    id: Number(row.id), employeeId: Number(row.employee_id), employeeNumber: String(row.employee_number), employeeName: `${row.first_name} ${row.last_name}`,
    position: row.position_title ?? null, department: row.department_name ?? null, letterType: String(row.letter_type), subject: String(row.subject),
    body: String(row.body), issuedOn: day(row.issued_on), issuedBy: String(row.username),
  };
}

// ---- Exits ------------------------------------------------------------------------------------

export async function listExits() {
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT x.*, e.employee_number, e.first_name, e.last_name, d.name AS department_name, u.username,
            (SELECT p.title FROM employee_assignments a JOIN positions p ON p.id = a.position_id
             WHERE a.employee_id = e.id ORDER BY a.start_date DESC, a.id DESC LIMIT 1) AS last_position,
            (SELECT dd.name FROM employee_assignments a JOIN departments dd ON dd.id = a.department_id
             WHERE a.employee_id = e.id ORDER BY a.start_date DESC, a.id DESC LIMIT 1) AS last_department
     FROM exit_records x ${employeeJoin} JOIN users u ON u.id = x.created_by
     ORDER BY CASE WHEN x.clearance_status = 'pending' THEN 0 ELSE 1 END, x.exit_date DESC`,
  );
  return rows.map((row) => ({
    employeeId: Number(row.employee_id), employeeNumber: String(row.employee_number), employeeName: `${row.first_name} ${row.last_name}`,
    position: row.last_position ?? null, department: row.department_name ?? row.last_department ?? null,
    exitDate: day(row.exit_date), reason: String(row.reason), clearanceStatus: String(row.clearance_status), recordedBy: String(row.username),
  }));
}

// ---- HR settings: leave types -----------------------------------------------------------------

export async function listAllLeaveTypes() {
  const companyId = await requireCompanyId(pool);
  const rows = await query<RowDataPacket[]>(pool, 'SELECT * FROM leave_types WHERE company_id = ? ORDER BY status, name', [companyId]);
  return rows.map((row) => ({ id: Number(row.id), code: String(row.code), name: String(row.name), daysPerYear: Number(row.days_per_year), paid: Number(row.paid) === 1, status: String(row.status) }));
}

export async function saveLeaveType(_auth: AuthContext, id: number | null, input: { code?: string; name: string; daysPerYear: number; paid: boolean; status?: 'active' | 'inactive' }, actor: Actor) {
  const companyId = await requireCompanyId(pool);
  if (id == null) {
    const code = (input.code ?? input.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
    if (!code) throw new HttpError(422, 'Give the leave type a name.', 'INVALID_NAME');
    const taken = await scalar(pool, 'SELECT COUNT(*) FROM leave_types WHERE company_id = ? AND code = ?', [companyId, code]);
    if (taken) throw new HttpError(409, 'A leave type with that code already exists.', 'DUPLICATE_LEAVE_TYPE');
    const result = await execute(pool, 'INSERT INTO leave_types (company_id, code, name, days_per_year, paid) VALUES (?, ?, ?, ?, ?)', [companyId, code, input.name, input.daysPerYear, input.paid ? 1 : 0]);
    await writeAudit(pool, { userId: actor.userId, action: 'hr.leave_type', module: 'hr', entityType: 'leave_type', entityId: result.insertId, newValue: { ...input, code }, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
    return { id: result.insertId };
  }
  const result = await execute(
    pool,
    'UPDATE leave_types SET name = ?, days_per_year = ?, paid = ?, status = ? WHERE id = ? AND company_id = ?',
    [input.name, input.daysPerYear, input.paid ? 1 : 0, input.status ?? 'active', id, companyId],
  );
  if (result.affectedRows === 0) throw notFound('Leave type');
  await writeAudit(pool, { userId: actor.userId, action: 'hr.leave_type', module: 'hr', entityType: 'leave_type', entityId: id, newValue: input, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
  return { id };
}
