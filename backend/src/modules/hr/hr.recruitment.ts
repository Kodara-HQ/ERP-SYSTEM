import type { RowDataPacket } from '../../database/rows';
import { pool } from '../../database/pool';
import { execute, query, queryOne, scalar, withTransaction } from '../../database/query';
import { writeAudit } from '../../services/auditService';
import { hasPermission } from '../../services/access';
import { departmentClause } from '../../services/visibility';
import { personnelVisibility } from '../../services/workspaces';
import { createEmployee } from '../employees/employees.service';
import type { AuthContext } from '../../types/auth';
import { HttpError, notFound } from '../../utils/httpError';
import { todayIso } from '../../utils/pagination';
import { createVacancy } from './hr.service';

type Actor = { userId: number; ipAddress: string | null; userAgent: string | null };

const day = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));
const money = (value: unknown) => (value == null ? null : Number(value));

/** Approved requisitions are vacancies: they can be advertised, put on hold, filled or closed. */
const APPROVED = ['open', 'on_hold', 'filled', 'closed'];

async function vacancyScope(auth: AuthContext, column: string) {
  return departmentClause(await personnelVisibility(auth), column);
}

async function assertVacancyAccess(auth: AuthContext, vacancyId: number) {
  const scope = await vacancyScope(auth, 'v.department_id');
  const row = await queryOne<RowDataPacket>(pool, `SELECT v.* FROM vacancies v WHERE v.id = ? AND ${scope.sql}`, [vacancyId, ...scope.params]);
  if (!row) throw notFound('Vacancy');
  return row;
}

async function assertApplicantAccess(auth: AuthContext, applicantId: number) {
  const scope = await vacancyScope(auth, 'v.department_id');
  const row = await queryOne<RowDataPacket>(
    pool,
    `SELECT a.*, v.status AS vacancy_status, v.department_id, v.position_id, v.branch_id, v.openings, v.filled
     FROM applicants a JOIN vacancies v ON v.id = a.vacancy_id WHERE a.id = ? AND ${scope.sql}`,
    [applicantId, ...scope.params],
  );
  if (!row) throw notFound('Applicant');
  return row;
}

function mapVacancyRow(row: RowDataPacket) {
  const advertising = Number(row.advertising_cost ?? 0);
  const agency = Number(row.agency_cost ?? 0);
  return {
    id: Number(row.id),
    title: row.title,
    positionTitle: row.position_title ?? null,
    departmentId: Number(row.department_id),
    departmentName: row.department_name ?? null,
    branchName: row.branch_name ?? null,
    openings: Number(row.openings),
    filled: Number(row.filled ?? 0),
    justification: row.justification ?? null,
    description: row.description ?? null,
    requirements: row.requirements ?? null,
    salaryMin: money(row.salary_min),
    salaryMax: money(row.salary_max),
    advertisingCost: advertising,
    agencyCost: agency,
    cost: advertising + agency,
    closingDate: day(row.closing_date),
    advertisedOn: day(row.advertised_on),
    openedOn: day(row.opened_on),
    closedOn: day(row.closed_on),
    requestedOn: day(row.created_at),
    requestedBy: row.requested_by ?? null,
    status: row.status,
    approved: APPROVED.includes(row.status),
    applicants: Number(row.applicant_count ?? 0),
    approvalRequestId: row.approval_request_id == null ? null : Number(row.approval_request_id),
    referenceNumber: row.reference_number ?? null,
  };
}

export async function listRecruitment(auth: AuthContext) {
  const scope = await vacancyScope(auth, 'v.department_id');
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT v.*, d.name AS department_name, p.title AS position_title, b.name AS branch_name, ar.reference_number,
            COALESCE(NULLIF(TRIM(CONCAT(COALESCE(re.first_name, ''), ' ', COALESCE(re.last_name, ''))), ''), u.username) AS requested_by,
            (SELECT COUNT(*) FROM applicants a WHERE a.vacancy_id = v.id) AS applicant_count
     FROM vacancies v
     JOIN departments d ON d.id = v.department_id
     LEFT JOIN positions p ON p.id = v.position_id
     LEFT JOIN branches b ON b.id = v.branch_id
     LEFT JOIN users u ON u.id = v.created_by
     LEFT JOIN employees re ON re.id = u.employee_id
     LEFT JOIN approval_requests ar ON ar.id = v.approval_request_id
     WHERE ${scope.sql}
     ORDER BY v.created_at DESC, v.id DESC`,
    scope.params,
  );
  return rows.map(mapVacancyRow);
}

/** A manpower request: it goes through the company's recruitment approval route before it can be advertised. */
export async function createRequisition(auth: AuthContext, input: {
  departmentId: number;
  positionId: number;
  branchId: number;
  headcount: number;
  justification: string;
}, actor: Actor) {
  const position = await queryOne<RowDataPacket>(pool, 'SELECT title FROM positions WHERE id = ?', [input.positionId]);
  if (!position) throw notFound('Job title');
  const created = await createVacancy(auth, {
    title: String(position.title),
    departmentId: input.departmentId,
    positionId: input.positionId,
    branchId: input.branchId,
    openings: input.headcount,
    description: input.justification,
    submit: true,
  }, actor);
  await execute(pool, 'UPDATE vacancies SET justification = ? WHERE id = ?', [input.justification, created.id]);
  return created;
}

export async function advertiseVacancy(auth: AuthContext, vacancyId: number, input: {
  title: string;
  description: string;
  requirements: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  closingDate?: string | null;
  advertisingCost?: number;
  agencyCost?: number;
}, actor: Actor) {
  const vacancy = await assertVacancyAccess(auth, vacancyId);
  if (vacancy.status !== 'open' && vacancy.status !== 'on_hold') {
    throw new HttpError(409, 'Only an approved requisition can be advertised.', 'REQUISITION_NOT_APPROVED');
  }
  if (input.salaryMin != null && input.salaryMax != null && input.salaryMax < input.salaryMin) {
    throw new HttpError(422, 'The top of the salary range is below the bottom.', 'INVALID_SALARY_RANGE');
  }
  const today = todayIso();
  if (input.closingDate && input.closingDate < today) {
    throw new HttpError(422, 'The closing date has already passed.', 'INVALID_DATES');
  }
  await execute(
    pool,
    `UPDATE vacancies SET title = ?, description = ?, requirements = ?, salary_min = ?, salary_max = ?, closing_date = ?,
       advertising_cost = ?, agency_cost = ?, advertised_on = COALESCE(advertised_on, ?), opened_on = COALESCE(opened_on, ?)
     WHERE id = ?`,
    [input.title, input.description, input.requirements, input.salaryMin ?? null, input.salaryMax ?? null, input.closingDate ?? null,
      input.advertisingCost ?? 0, input.agencyCost ?? 0, today, today, vacancyId],
  );
  await writeAudit(pool, {
    userId: actor.userId, action: 'vacancy.advertise', module: 'hr', entityType: 'vacancy', entityId: vacancyId,
    newValue: { title: input.title, closingDate: input.closingDate ?? null }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return (await listRecruitment(auth)).find((row) => row.id === vacancyId);
}

export async function setVacancyStatus(auth: AuthContext, vacancyId: number, status: 'open' | 'on_hold' | 'closed', actor: Actor) {
  const vacancy = await assertVacancyAccess(auth, vacancyId);
  if (!['open', 'on_hold'].includes(String(vacancy.status))) {
    throw new HttpError(409, 'This vacancy can no longer be changed.', 'VACANCY_LOCKED');
  }
  await execute(pool, `UPDATE vacancies SET status = ?, closed_on = ? WHERE id = ?`, [status, status === 'closed' ? todayIso() : null, vacancyId]);
  await writeAudit(pool, {
    userId: actor.userId, action: `vacancy.${status}`, module: 'hr', entityType: 'vacancy', entityId: vacancyId,
    previousValue: { status: vacancy.status }, newValue: { status }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: vacancyId, status };
}

export async function listAllApplicants(auth: AuthContext, vacancyId?: number) {
  const scope = await vacancyScope(auth, 'v.department_id');
  const where = [scope.sql];
  const params: unknown[] = [...scope.params];
  if (vacancyId) {
    where.push('a.vacancy_id = ?');
    params.push(vacancyId);
  }
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT a.*, v.title AS vacancy_title, v.status AS vacancy_status, e.employee_number
     FROM applicants a
     JOIN vacancies v ON v.id = a.vacancy_id
     LEFT JOIN employees e ON e.id = a.employee_id
     WHERE ${where.join(' AND ')}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 300`,
    params,
  );
  const ids = rows.map((row) => Number(row.id));
  const interviews = ids.length ? await query<RowDataPacket[]>(
    pool,
    `SELECT i.*, CONCAT(COALESCE(e.first_name, ''), ' ', COALESCE(e.last_name, '')) AS interviewer
     FROM applicant_interviews i LEFT JOIN employees e ON e.id = i.interviewer_employee_id
     WHERE i.applicant_id IN (${ids.map(() => '?').join(', ')}) ORDER BY i.scheduled_at`,
    ids,
  ) : [];
  const offers = ids.length ? await query<RowDataPacket[]>(
    pool,
    `SELECT * FROM job_offers WHERE applicant_id IN (${ids.map(() => '?').join(', ')}) ORDER BY created_at`,
    ids,
  ) : [];
  const seesPay = hasPermission(auth, 'hr.manage') || hasPermission(auth, 'payroll.view') || hasPermission(auth, 'payroll.manage');
  return rows.map((row) => {
    const id = Number(row.id);
    return {
      id,
      vacancyId: Number(row.vacancy_id),
      vacancyTitle: row.vacancy_title,
      vacancyStatus: row.vacancy_status,
      firstName: row.first_name,
      lastName: row.last_name,
      email: row.email,
      phone: row.phone,
      source: row.source ?? null,
      screeningScore: money(row.screening_score),
      status: row.status,
      notes: row.notes ?? null,
      appliedOn: day(row.created_at),
      hiredOn: day(row.hired_on),
      employeeId: row.employee_id == null ? null : Number(row.employee_id),
      employeeNumber: row.employee_number ?? null,
      interviews: interviews.filter((item) => Number(item.applicant_id) === id).map((item) => ({
        id: Number(item.id),
        scheduledAt: item.scheduled_at instanceof Date ? item.scheduled_at.toISOString() : String(item.scheduled_at),
        mode: item.mode,
        location: item.location ?? null,
        interviewer: String(item.interviewer ?? '').trim() || null,
        score: money(item.score),
        recommendation: item.recommendation ?? null,
        comments: item.comments ?? null,
      })),
      offers: offers.filter((item) => Number(item.applicant_id) === id).map((item) => ({
        id: Number(item.id),
        basicSalary: seesPay ? money(item.basic_salary) : null,
        startDate: day(item.start_date),
        expiresOn: day(item.expires_on),
        employmentType: item.employment_type,
        status: item.status,
        notes: item.notes ?? null,
      })),
    };
  });
}

export async function registerApplicant(auth: AuthContext, input: {
  vacancyId: number;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  screeningScore?: number | null;
  notes?: string | null;
}, actor: Actor) {
  const vacancy = await assertVacancyAccess(auth, input.vacancyId);
  if (vacancy.status !== 'open') throw new HttpError(409, 'Applicants can be added only to an open vacancy.', 'VACANCY_NOT_OPEN');
  if (input.email && await scalar(pool, 'SELECT COUNT(*) FROM applicants WHERE vacancy_id = ? AND LOWER(email) = LOWER(?)', [input.vacancyId, input.email])) {
    throw new HttpError(409, 'This person has already applied for this vacancy.', 'DUPLICATE_APPLICANT');
  }
  const status = input.screeningScore != null ? 'screened' : 'applied';
  const created = await execute(
    pool,
    `INSERT INTO applicants (vacancy_id, first_name, last_name, email, phone, source, screening_score, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [input.vacancyId, input.firstName, input.lastName, input.email || null, input.phone ?? null, input.source ?? null, input.screeningScore ?? null, input.notes ?? null, status],
  );
  await writeAudit(pool, {
    userId: actor.userId, action: 'applicant.create', module: 'hr', entityType: 'applicant', entityId: created.insertId,
    newValue: { vacancyId: input.vacancyId, status }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: created.insertId, status };
}

const STAGES = ['applied', 'screened', 'shortlisted', 'interview', 'offered'];

export async function setApplicantStatus(auth: AuthContext, applicantId: number, input: { status: 'screened' | 'shortlisted' | 'rejected' | 'withdrawn'; screeningScore?: number | null; notes?: string | null }, actor: Actor) {
  const applicant = await assertApplicantAccess(auth, applicantId);
  if (!STAGES.includes(String(applicant.status))) {
    throw new HttpError(409, 'This applicant is no longer in the pipeline.', 'APPLICANT_CLOSED');
  }
  if (input.status === 'rejected' || input.status === 'withdrawn') {
    await execute(pool, `UPDATE job_offers SET status = 'withdrawn' WHERE applicant_id = ? AND status = 'sent'`, [applicantId]);
  }
  await execute(
    pool,
    'UPDATE applicants SET status = ?, screening_score = COALESCE(?, screening_score), notes = COALESCE(?, notes) WHERE id = ?',
    [input.status, input.screeningScore ?? null, input.notes ?? null, applicantId],
  );
  await writeAudit(pool, {
    userId: actor.userId, action: `applicant.${input.status}`, module: 'hr', entityType: 'applicant', entityId: applicantId,
    previousValue: { status: applicant.status }, newValue: { status: input.status }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: applicantId, status: input.status };
}

export async function scheduleInterview(auth: AuthContext, applicantId: number, input: {
  scheduledAt: string;
  mode: 'in_person' | 'phone' | 'video';
  location?: string | null;
  interviewerEmployeeId?: number | null;
}, actor: Actor) {
  const applicant = await assertApplicantAccess(auth, applicantId);
  if (!STAGES.includes(String(applicant.status))) {
    throw new HttpError(409, 'This applicant is no longer in the pipeline.', 'APPLICANT_CLOSED');
  }
  const when = new Date(input.scheduledAt);
  if (Number.isNaN(when.getTime())) throw new HttpError(422, 'Pick a date and time for the interview.', 'INVALID_DATES');
  const created = await execute(
    pool,
    `INSERT INTO applicant_interviews (applicant_id, scheduled_at, mode, location, interviewer_employee_id, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    [applicantId, when, input.mode, input.location ?? null, input.interviewerEmployeeId ?? null, actor.userId],
  );
  if (['applied', 'screened', 'shortlisted'].includes(String(applicant.status))) {
    await execute(pool, `UPDATE applicants SET status = 'interview' WHERE id = ?`, [applicantId]);
  }
  await writeAudit(pool, {
    userId: actor.userId, action: 'applicant.interview', module: 'hr', entityType: 'applicant', entityId: applicantId,
    newValue: { interviewId: created.insertId, scheduledAt: when.toISOString() }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: created.insertId };
}

export async function recordInterviewResult(auth: AuthContext, interviewId: number, input: { score?: number | null; recommendation: 'hire' | 'consider' | 'reject'; comments?: string | null }, actor: Actor) {
  const interview = await queryOne<RowDataPacket>(pool, 'SELECT applicant_id FROM applicant_interviews WHERE id = ?', [interviewId]);
  if (!interview) throw notFound('Interview');
  await assertApplicantAccess(auth, Number(interview.applicant_id));
  await execute(pool, 'UPDATE applicant_interviews SET score = ?, recommendation = ?, comments = ? WHERE id = ?', [input.score ?? null, input.recommendation, input.comments ?? null, interviewId]);
  await writeAudit(pool, {
    userId: actor.userId, action: 'applicant.interview_result', module: 'hr', entityType: 'applicant', entityId: Number(interview.applicant_id),
    newValue: { interviewId, recommendation: input.recommendation }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: interviewId };
}

export async function makeOffer(auth: AuthContext, applicantId: number, input: {
  basicSalary: number;
  startDate: string;
  expiresOn?: string | null;
  employmentType: 'permanent' | 'fixed_term' | 'temporary' | 'casual' | 'intern';
  notes?: string | null;
}, actor: Actor) {
  const applicant = await assertApplicantAccess(auth, applicantId);
  if (!STAGES.includes(String(applicant.status))) throw new HttpError(409, 'This applicant is no longer in the pipeline.', 'APPLICANT_CLOSED');
  if (applicant.vacancy_status !== 'open') throw new HttpError(409, 'This vacancy is not open.', 'VACANCY_NOT_OPEN');
  if (await scalar(pool, `SELECT COUNT(*) FROM job_offers WHERE applicant_id = ? AND status = 'sent'`, [applicantId])) {
    throw new HttpError(409, 'This applicant already has an offer waiting for an answer.', 'OFFER_PENDING');
  }
  if (input.expiresOn && input.expiresOn < todayIso()) throw new HttpError(422, 'The offer expiry date has already passed.', 'INVALID_DATES');
  const created = await execute(
    pool,
    `INSERT INTO job_offers (applicant_id, basic_salary, start_date, expires_on, employment_type, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [applicantId, input.basicSalary, input.startDate, input.expiresOn ?? null, input.employmentType, input.notes ?? null, actor.userId],
  );
  await execute(pool, `UPDATE applicants SET status = 'offered' WHERE id = ?`, [applicantId]);
  await writeAudit(pool, {
    userId: actor.userId, action: 'applicant.offer', module: 'hr', entityType: 'applicant', entityId: applicantId,
    newValue: { offerId: created.insertId, startDate: input.startDate }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
  });
  return { id: created.insertId, status: 'sent' };
}

/**
 * Records the candidate's answer. An accepted offer creates the employee record on probation, with the
 * salary when the person recording it may set salaries, and an optional self-service sign-in.
 */
export async function respondToOffer(auth: AuthContext, offerId: number, input: { decision: 'accepted' | 'declined' | 'withdrawn'; createLogin?: boolean }, actor: Actor) {
  const offer = await queryOne<RowDataPacket>(pool, 'SELECT * FROM job_offers WHERE id = ?', [offerId]);
  if (!offer) throw notFound('Offer');
  const applicant = await assertApplicantAccess(auth, Number(offer.applicant_id));
  if (offer.status !== 'sent') throw new HttpError(409, 'This offer has already been answered.', 'OFFER_CLOSED');
  if (input.decision !== 'accepted') {
    await execute(pool, 'UPDATE job_offers SET status = ? WHERE id = ?', [input.decision, offerId]);
    await execute(pool, `UPDATE applicants SET status = ? WHERE id = ?`, [input.decision === 'declined' ? 'withdrawn' : 'shortlisted', applicant.id]);
    await writeAudit(pool, {
      userId: actor.userId, action: `offer.${input.decision}`, module: 'hr', entityType: 'applicant', entityId: Number(applicant.id),
      newValue: { offerId }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
    });
    return { offerId, status: input.decision };
  }
  if (applicant.vacancy_status !== 'open') throw new HttpError(409, 'This vacancy is not open.', 'VACANCY_NOT_OPEN');
  const startDate = day(offer.start_date)!;
  const withSalary = hasPermission(auth, 'payroll.manage');
  const employee = await createEmployee(auth, {
    firstName: applicant.first_name,
    lastName: applicant.last_name,
    workEmail: applicant.email || null,
    phone: applicant.phone || null,
    employmentType: offer.employment_type,
    employmentStatus: 'probation',
    confidentialityLevel: 'standard',
    departmentId: Number(applicant.department_id),
    positionId: Number(applicant.position_id),
    branchId: Number(applicant.branch_id),
    assignmentType: 'substantive',
    isPrimary: true,
    startDate,
    assignmentStartDate: startDate,
    hireDate: startDate,
    basicSalary: withSalary ? Number(offer.basic_salary) : undefined,
    createLogin: input.createLogin ?? false,
  } as never, actor);
  const today = todayIso();
  await withTransaction(async (connection) => {
    await execute(connection, `UPDATE job_offers SET status = 'accepted', employee_id = ? WHERE id = ?`, [employee.id, offerId]);
    await execute(connection, `UPDATE applicants SET status = 'hired', employee_id = ?, hired_on = ? WHERE id = ?`, [employee.id, today, applicant.id]);
    const filled = Number(applicant.filled ?? 0) + 1;
    const done = filled >= Number(applicant.openings);
    await execute(
      connection,
      `UPDATE vacancies SET filled = ?, status = ?, closed_on = ? WHERE id = ?`,
      [filled, done ? 'filled' : 'open', done ? today : null, applicant.vacancy_id],
    );
    for (const title of ['Issue company identity', 'Confirm workstation and access', 'Complete induction with the supervisor']) {
      await execute(connection, 'INSERT INTO onboarding_tasks (employee_id, title, due_date, created_by) VALUES (?, ?, ?, ?)', [employee.id, title, startDate, actor.userId]);
    }
    await writeAudit(connection, {
      userId: actor.userId, action: 'offer.accepted', module: 'hr', entityType: 'applicant', entityId: Number(applicant.id),
      newValue: { offerId, employeeId: employee.id }, ipAddress: actor.ipAddress, userAgent: actor.userAgent,
    });
  });
  const login = (employee as { login?: unknown }).login ?? null;
  return { offerId, status: 'accepted', employeeId: employee.id, employeeNumber: employee.employeeNumber, salaryRecorded: withSalary, login };
}

export async function recruitmentMetrics(auth: AuthContext) {
  const scope = await vacancyScope(auth, 'v.department_id');
  const rows = await query<RowDataPacket[]>(
    pool,
    `SELECT v.id, v.title, v.status, v.openings, v.filled, v.advertising_cost, v.agency_cost, v.opened_on, d.name AS department_name,
            (SELECT COUNT(*) FROM applicants a WHERE a.vacancy_id = v.id) AS applicants,
            (SELECT COUNT(*) FROM applicants a WHERE a.vacancy_id = v.id AND a.status IN ('shortlisted', 'interview', 'offered', 'hired')) AS shortlisted,
            (SELECT MIN(a.hired_on) FROM applicants a WHERE a.vacancy_id = v.id AND a.hired_on IS NOT NULL) AS first_hire
     FROM vacancies v JOIN departments d ON d.id = v.department_id
     WHERE v.status IN ('open', 'on_hold', 'filled', 'closed') AND ${scope.sql}
     ORDER BY v.created_at DESC`,
    scope.params,
  );
  return rows.map((row) => {
    const opened = day(row.opened_on);
    const hired = day(row.first_hire);
    const timeToHire = opened && hired ? Math.max(0, Math.round((Date.parse(hired) - Date.parse(opened)) / 86_400_000)) : null;
    const applicants = Number(row.applicants);
    const cost = Number(row.advertising_cost ?? 0) + Number(row.agency_cost ?? 0);
    const filled = Number(row.filled ?? 0);
    return {
      id: Number(row.id),
      title: row.title,
      departmentName: row.department_name,
      openings: Number(row.openings),
      filled,
      applicants,
      shortlisted: Number(row.shortlisted),
      cost,
      costPerHire: filled > 0 ? Math.round((cost / filled) * 100) / 100 : null,
      timeToHire,
      status: row.status,
    };
  });
}
