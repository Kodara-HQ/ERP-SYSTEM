import type { RowDataPacket } from '../../database/rows';
import { pool } from '../../database/pool';
import { query } from '../../database/query';
import { hasPermission } from '../../services/access';
import { departmentClause } from '../../services/visibility';
import { personnelVisibility } from '../../services/workspaces';
import type { AuthContext } from '../../types/auth';
import { HttpError } from '../../utils/httpError';
import { todayIso } from '../../utils/pagination';
import type { ReportTable } from '../../services/reportFiles';

type Cell = string | number | null;
export interface HrReport {
  name: string;
  title: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, Cell>>;
}
export interface ReportFilters { departmentId?: number; from?: string; to?: string }

interface Definition {
  title: string;
  allowed: (auth: AuthContext) => boolean;
  run: (ctx: Context) => Promise<Omit<HrReport, 'name' | 'title'>>;
}
interface Context { scope: { sql: string; params: unknown[] }; from: string; to: string }

const day = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));
const words = (value: unknown) => (value == null ? null : String(value).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()));
const num = (value: unknown) => (value == null ? 0 : Number(value));
const cols = (pairs: Array<[string, string]>) => pairs.map(([key, label]) => ({ key, label }));

const hr = (auth: AuthContext) => hasPermission(auth, 'hr.view');
const payroll = (auth: AuthContext) => ['payroll.view', 'payroll.manage', 'payroll.verify'].some((code) => hasPermission(auth, code));
const confidential = (auth: AuthContext) => hasPermission(auth, 'employees.view_confidential');

/** Every report reads people through their current primary placement, so department filters and visibility agree. */
const PLACED = `
  JOIN employee_assignments ea ON ea.employee_id = e.id AND ea.is_primary = 1 AND ea.end_date IS NULL
  LEFT JOIN departments d ON d.id = ea.department_id
`;
const NAME = `CONCAT(e.first_name, ' ', e.last_name)`;

const definitions: Record<string, Definition> = {
  employees: {
    title: 'Employee master list',
    allowed: hr,
    run: async ({ scope }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT e.employee_number, ${NAME} AS name, d.name AS department, p.title AS job_title, b.name AS location,
               (SELECT er.employment_type FROM employment_records er WHERE er.employee_id = e.id ORDER BY er.start_date DESC, er.id DESC LIMIT 1) AS employment_type, e.employment_status, e.hire_date, e.phone, e.work_email
        FROM employees e ${PLACED}
        LEFT JOIN positions p ON p.id = ea.position_id
        LEFT JOIN branches b ON b.id = ea.branch_id
        WHERE e.deleted_at IS NULL AND ${scope.sql}
        ORDER BY e.employee_number`, scope.params);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['jobTitle', 'Job title'], ['location', 'Location'], ['type', 'Type'], ['status', 'Status'], ['hired', 'Hired'], ['phone', 'Phone'], ['email', 'Email']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, jobTitle: r.job_title, location: r.location, type: words(r.employment_type), status: words(r.employment_status), hired: day(r.hire_date), phone: r.phone, email: r.work_email })),
      };
    },
  },
  headcount: {
    title: 'Headcount by department',
    allowed: hr,
    run: async ({ scope }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT d.name AS department,
               SUM(CASE WHEN e.employment_status = 'active' THEN 1 ELSE 0 END) AS active,
               SUM(CASE WHEN e.employment_status = 'probation' THEN 1 ELSE 0 END) AS probation,
               SUM(CASE WHEN e.employment_status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
               COUNT(*) AS total
        FROM employees e ${PLACED}
        WHERE e.deleted_at IS NULL AND e.employment_status <> 'exited' AND ${scope.sql}
        GROUP BY d.id, d.name ORDER BY d.name`, scope.params);
      return {
        columns: cols([['department', 'Department'], ['active', 'Active'], ['probation', 'On probation'], ['suspended', 'Suspended'], ['total', 'Total']]),
        rows: rows.map((r) => ({ department: r.department, active: num(r.active), probation: num(r.probation), suspended: num(r.suspended), total: num(r.total) })),
      };
    },
  },
  demographics: {
    title: 'Demographics',
    allowed: (auth) => hr(auth) && confidential(auth),
    run: async ({ scope }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT d.name AS department, e.gender, e.date_of_birth
        FROM employees e ${PLACED}
        WHERE e.deleted_at IS NULL AND e.employment_status <> 'exited' AND ${scope.sql}`, scope.params);
      const today = todayIso();
      const band = (dob: string | null) => {
        if (!dob) return 'Not recorded';
        const age = Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - (today.slice(5) < dob.slice(5) ? 1 : 0);
        if (age < 25) return 'Under 25';
        if (age < 35) return '25 to 34';
        if (age < 45) return '35 to 44';
        if (age < 55) return '45 to 54';
        return '55 and over';
      };
      const groups = new Map<string, number>();
      for (const r of rows) {
        const key = `${r.department ?? 'No department'}|${words(r.gender) ?? 'Not recorded'}|${band(day(r.date_of_birth))}`;
        groups.set(key, (groups.get(key) ?? 0) + 1);
      }
      return {
        columns: cols([['department', 'Department'], ['gender', 'Gender'], ['age', 'Age group'], ['count', 'Employees']]),
        rows: [...groups.entries()].sort().map(([key, count]) => {
          const [department, gender, age] = key.split('|');
          return { department: department!, gender: gender!, age: age!, count };
        }),
      };
    },
  },
  attendance: {
    title: 'Attendance',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT e.employee_number, ${NAME} AS name, d.name AS department,
               SUM(CASE WHEN ar.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
               SUM(CASE WHEN ar.attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent,
               SUM(CASE WHEN ar.attendance_status = 'leave' THEN 1 ELSE 0 END) AS on_leave,
               SUM(CASE WHEN ar.attendance_status = 'off' THEN 1 ELSE 0 END) AS off_days
        FROM attendance_records ar JOIN employees e ON e.id = ar.employee_id ${PLACED}
        WHERE ar.work_date BETWEEN ? AND ? AND ${scope.sql}
        GROUP BY e.id, e.employee_number, e.first_name, e.last_name, d.name ORDER BY e.employee_number`, [from, to, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['present', 'Present'], ['absent', 'Absent'], ['leave', 'On leave'], ['off', 'Off']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, present: num(r.present), absent: num(r.absent), leave: num(r.on_leave), off: num(r.off_days) })),
      };
    },
  },
  absenteeism: {
    title: 'Absenteeism',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT e.employee_number, ${NAME} AS name, d.name AS department,
               SUM(CASE WHEN ar.attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent,
               SUM(CASE WHEN ar.attendance_status IN ('present', 'absent') THEN 1 ELSE 0 END) AS expected
        FROM attendance_records ar JOIN employees e ON e.id = ar.employee_id ${PLACED}
        WHERE ar.work_date BETWEEN ? AND ? AND ${scope.sql}
        GROUP BY e.id, e.employee_number, e.first_name, e.last_name, d.name
        HAVING SUM(CASE WHEN ar.attendance_status = 'absent' THEN 1 ELSE 0 END) > 0
        ORDER BY absent DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['absent', 'Days absent'], ['expected', 'Working days recorded'], ['rate', 'Absence rate %']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, absent: num(r.absent), expected: num(r.expected), rate: num(r.expected) ? Math.round((num(r.absent) / num(r.expected)) * 1000) / 10 : 0 })),
      };
    },
  },
  leave: {
    title: 'Leave utilisation',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT e.employee_number, ${NAME} AS name, d.name AS department, lt.name AS leave_type, COUNT(lr.id) AS requests, SUM(lr.days) AS days
        FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id JOIN employees e ON e.id = lr.employee_id ${PLACED}
        WHERE lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ? AND ${scope.sql}
        GROUP BY e.id, e.employee_number, e.first_name, e.last_name, d.name, lt.name ORDER BY e.employee_number, lt.name`, [to, from, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['type', 'Leave type'], ['requests', 'Requests'], ['days', 'Days taken']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, type: r.leave_type, requests: num(r.requests), days: num(r.days) })),
      };
    },
  },
  turnover: {
    title: 'Employee turnover',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT ${NAME} AS name, e.employee_number, (SELECT er.employment_type FROM employment_records er WHERE er.employee_id = e.id ORDER BY er.start_date DESC, er.id DESC LIMIT 1) AS employment_type, x.exit_date, x.reason, x.clearance_status,
               (SELECT dd.name FROM employee_assignments a2 JOIN departments dd ON dd.id = a2.department_id
                WHERE a2.employee_id = e.id AND a2.is_primary = 1 ORDER BY a2.start_date DESC LIMIT 1) AS department
        FROM exit_records x JOIN employees e ON e.id = x.employee_id
        WHERE x.exit_date BETWEEN ? AND ?
          AND EXISTS (SELECT 1 FROM employee_assignments ea WHERE ea.employee_id = e.id AND ea.is_primary = 1 AND ${scope.sql})
        ORDER BY x.exit_date DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['name', 'Employee'], ['department', 'Department'], ['type', 'Type'], ['lastDay', 'Last day'], ['reason', 'Reason'], ['status', 'Status']]),
        rows: rows.map((r) => ({ name: r.name, department: r.department, type: words(r.employment_type), lastDay: day(r.exit_date), reason: r.reason, status: r.clearance_status === 'cleared' ? 'Cleared' : 'Clearance pending' })),
      };
    },
  },
  recruitment: {
    title: 'Recruitment',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT v.title, d.name AS department, v.openings, v.filled, v.status, v.advertising_cost, v.agency_cost, v.opened_on, v.created_at,
               (SELECT COUNT(*) FROM applicants a WHERE a.vacancy_id = v.id) AS applicants,
               (SELECT MIN(a.hired_on) FROM applicants a WHERE a.vacancy_id = v.id) AS first_hire
        FROM vacancies v JOIN departments d ON d.id = v.department_id
        WHERE CAST(v.created_at AS DATE) BETWEEN ? AND ? AND ${scope.sql.replace(/ea\.department_id/g, 'v.department_id')}
        ORDER BY v.created_at DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['role', 'Role'], ['department', 'Department'], ['openings', 'Openings'], ['filled', 'Filled'], ['applicants', 'Applicants'], ['cost', 'Cost (GHS)'], ['days', 'Days to hire'], ['status', 'Status']]),
        rows: rows.map((r) => {
          const opened = day(r.opened_on);
          const hired = day(r.first_hire);
          return {
            role: r.title, department: r.department, openings: num(r.openings), filled: num(r.filled), applicants: num(r.applicants),
            cost: num(r.advertising_cost) + num(r.agency_cost),
            days: opened && hired ? Math.max(0, Math.round((Date.parse(hired) - Date.parse(opened)) / 86_400_000)) : null,
            status: words(r.status),
          };
        }),
      };
    },
  },
  contracts: {
    title: 'Contracts',
    allowed: hr,
    run: async ({ scope }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT ${NAME} AS name, e.employee_number, d.name AS department, c.title, c.contract_type, c.start_date, c.end_date, c.status
        FROM employment_contracts c JOIN employees e ON e.id = c.employee_id ${PLACED}
        WHERE ${scope.sql}
        ORDER BY CASE WHEN c.status = 'active' THEN 0 ELSE 1 END, c.end_date IS NULL, c.end_date`, scope.params);
      const today = Date.parse(todayIso());
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['contract', 'Contract'], ['type', 'Type'], ['start', 'Start'], ['end', 'End'], ['daysLeft', 'Days left'], ['status', 'Status']]),
        rows: rows.map((r) => {
          const end = day(r.end_date);
          return {
            number: r.employee_number, name: r.name, department: r.department, contract: r.title ?? words(r.contract_type), type: words(r.contract_type),
            start: day(r.start_date), end: end ?? 'Open-ended',
            daysLeft: end && r.status === 'active' ? Math.round((Date.parse(end) - today) / 86_400_000) : null,
            status: words(r.status),
          };
        }),
      };
    },
  },
  training: {
    title: 'Training',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT ${NAME} AS name, e.employee_number, d.name AS department, t.course_name, t.provider, t.start_date, t.end_date, t.status, t.result
        FROM training_records t JOIN employees e ON e.id = t.employee_id ${PLACED}
        WHERE t.start_date BETWEEN ? AND ? AND ${scope.sql} ORDER BY t.start_date DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['course', 'Course'], ['provider', 'Provider'], ['start', 'Start'], ['end', 'End'], ['status', 'Status'], ['result', 'Result']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, course: r.course_name, provider: r.provider, start: day(r.start_date), end: day(r.end_date), status: words(r.status), result: r.result })),
      };
    },
  },
  performance: {
    title: 'Appraisals',
    allowed: hr,
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT ${NAME} AS name, e.employee_number, d.name AS department, a.period_start, a.period_end, a.rating, a.status
        FROM appraisals a JOIN employees e ON e.id = a.employee_id ${PLACED}
        WHERE a.period_end BETWEEN ? AND ? AND ${scope.sql} ORDER BY a.period_end DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['period', 'Period'], ['rating', 'Rating'], ['status', 'Status']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, period: `${day(r.period_start)} to ${day(r.period_end)}`, rating: num(r.rating), status: words(r.status) })),
      };
    },
  },
  discipline: {
    title: 'Discipline',
    allowed: (auth) => hr(auth) && hasPermission(auth, 'hr.view_confidential'),
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT ${NAME} AS name, e.employee_number, d.name AS department, r.incident_date, r.category, r.action_taken, r.status
        FROM disciplinary_records r JOIN employees e ON e.id = r.employee_id ${PLACED}
        WHERE r.incident_date BETWEEN ? AND ? AND ${scope.sql} ORDER BY r.incident_date DESC`, [from, to, ...scope.params]);
      return {
        columns: cols([['number', 'Emp ID'], ['name', 'Employee'], ['department', 'Department'], ['date', 'Incident date'], ['category', 'Category'], ['action', 'Action taken'], ['status', 'Status']]),
        rows: rows.map((r) => ({ number: r.employee_number, name: r.name, department: r.department, date: day(r.incident_date), category: r.category, action: r.action_taken, status: words(r.status) })),
      };
    },
  },
  payroll: {
    title: 'Payroll by department',
    allowed: (auth) => hr(auth) && payroll(auth),
    run: async ({ scope, from, to }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT pr.reference_number, pr.period_year, pr.period_month, pr.status, d.name AS department,
               COUNT(pl.id) AS employees, SUM(pl.basic_salary) AS basic, SUM(pl.allowances) AS allowances, SUM(pl.deductions) AS deductions, SUM(pl.net_pay) AS net
        FROM payroll_lines pl JOIN payroll_runs pr ON pr.id = pl.payroll_run_id
        LEFT JOIN departments d ON d.id = pl.department_id
        WHERE (pr.period_year * 100 + pr.period_month) BETWEEN ? AND ? AND ${scope.sql.replace(/ea\.department_id/g, 'pl.department_id')}
        GROUP BY pr.id, pr.reference_number, pr.period_year, pr.period_month, pr.status, d.name
        ORDER BY pr.period_year DESC, pr.period_month DESC, d.name`,
        [Number(from.slice(0, 4)) * 100 + Number(from.slice(5, 7)), Number(to.slice(0, 4)) * 100 + Number(to.slice(5, 7)), ...scope.params]);
      return {
        columns: cols([['run', 'Payroll run'], ['period', 'Period'], ['department', 'Department'], ['employees', 'Employees'], ['basic', 'Basic (GHS)'], ['allowances', 'Allowances'], ['deductions', 'Deductions'], ['net', 'Net pay'], ['status', 'Status']]),
        rows: rows.map((r) => ({ run: r.reference_number, period: `${r.period_year}-${String(r.period_month).padStart(2, '0')}`, department: r.department ?? 'No department', employees: num(r.employees), basic: num(r.basic), allowances: num(r.allowances), deductions: num(r.deductions), net: num(r.net), status: words(r.status) })),
      };
    },
  },
  cost: {
    title: 'Employee cost',
    allowed: (auth) => hr(auth) && payroll(auth),
    run: async ({ scope }) => {
      const rows = await query<RowDataPacket[]>(pool, `
        SELECT d.name AS department, COUNT(DISTINCT e.id) AS employees,
               COALESCE(SUM(c.basic_salary), 0) AS basic, COALESCE(SUM(c.allowances), 0) AS allowances
        FROM employees e ${PLACED}
        LEFT JOIN employee_compensation c ON c.employee_id = e.id AND c.status = 'active'
        WHERE e.deleted_at IS NULL AND e.employment_status <> 'exited' AND ${scope.sql}
        GROUP BY d.id, d.name ORDER BY d.name`, scope.params);
      return {
        columns: cols([['department', 'Department'], ['employees', 'Employees'], ['basic', 'Monthly basic (GHS)'], ['allowances', 'Monthly allowances'], ['monthly', 'Monthly cost'], ['annual', 'Annual cost']]),
        rows: rows.map((r) => {
          const monthly = num(r.basic) + num(r.allowances);
          return { department: r.department, employees: num(r.employees), basic: num(r.basic), allowances: num(r.allowances), monthly, annual: monthly * 12 };
        }),
      };
    },
  },
};

export function reportCatalog(auth: AuthContext) {
  return Object.entries(definitions).filter(([, item]) => item.allowed(auth)).map(([name, item]) => ({ name, title: item.title }));
}

export async function runReport(auth: AuthContext, name: string, filters: ReportFilters): Promise<HrReport> {
  const definition = definitions[name];
  if (!definition) throw new HttpError(404, 'There is no such report.', 'NOT_FOUND');
  if (!definition.allowed(auth)) throw new HttpError(403, 'You cannot open this report.', 'FORBIDDEN');
  const today = todayIso();
  const from = filters.from ?? `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const to = filters.to ?? today;
  if (to < from) throw new HttpError(422, 'The end date is before the start date.', 'INVALID_DATES');
  const visible = departmentClause(await personnelVisibility(auth), 'ea.department_id');
  const scope = filters.departmentId
    ? { sql: `(${visible.sql}) AND ea.department_id = ?`, params: [...visible.params, filters.departmentId] }
    : visible;
  const result = await definition.run({ scope, from, to });
  return { name, title: definition.title, ...result };
}

export function reportToTable(report: HrReport): ReportTable {
  return {
    title: report.title,
    columns: report.columns.map((column) => column.label),
    rows: report.rows.map((row) => report.columns.map((column) => row[column.key] ?? '')),
  };
}
