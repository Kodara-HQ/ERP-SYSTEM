import { describe, expect, it } from 'vitest';
import { canOpenPath, isSelfServiceOnly, visibleNavigation } from './navigation';

describe('navigation permissions', () => {
  it('hides administration from an operational role', () => {
    const items = visibleNavigation(['dashboard.view', 'departments.view', 'positions.view', 'notifications.view']);
    expect(items.map((item) => item.to)).toEqual(['/', '/company-overview', '/organisation/departments', '/organisation/positions']);
  });

  it('shows the audit log only with audit permission', () => {
    expect(visibleNavigation(['dashboard.view']).some((item) => item.to === '/admin/audit')).toBe(false);
    expect(visibleNavigation(['audit.view']).some((item) => item.to === '/admin/audit')).toBe(true);
  });

  it('shows approval governance to the CEO and the administrator but not to department staff', () => {
    expect(visibleNavigation(['governance.view'], ['*']).some((item) => item.to === '/admin/governance')).toBe(true);
    expect(visibleNavigation(['dashboard.view', 'reports.submit'], ['operations']).some((item) => item.to === '/admin/governance')).toBe(false);
    expect(visibleNavigation(['dashboard.view', 'reports.submit'], ['operations']).some((item) => item.to === '/management')).toBe(true);
  });

  it('shows approval requests to someone who can view them', () => {
    expect(visibleNavigation(['approvals.view']).some((item) => item.to === '/approvals')).toBe(true);
    expect(visibleNavigation(['approvals.view']).some((item) => item.to === '/approvals/workflows')).toBe(false);
  });

  it('shows leave self-service without HR reports', () => {
    const items = visibleNavigation(['leave.apply', 'attendance.self']);
    expect(items.some((item) => item.to === '/hr')).toBe(true);
    expect(items.some((item) => item.to === '/hr/reports')).toBe(false);
  });

  it('shows HR reports to someone who can view HR', () => {
    expect(visibleNavigation(['hr.view']).some((item) => item.to === '/hr/reports')).toBe(true);
    expect(visibleNavigation(['dashboard.view']).some((item) => item.to === '/hr')).toBe(false);
  });

  it('shows procurement and stock to the roles that hold those permissions', () => {
    expect(visibleNavigation(['procurement.view']).some((item) => item.to === '/procurement')).toBe(true);
    expect(visibleNavigation(['procurement.request']).some((item) => item.to === '/procurement')).toBe(true);
    expect(visibleNavigation(['inventory.manage']).some((item) => item.to === '/inventory')).toBe(true);
    expect(visibleNavigation(['inventory.view']).some((item) => item.to === '/inventory/reports')).toBe(true);
    expect(visibleNavigation(['finance.view']).some((item) => item.to === '/finance/reports')).toBe(true);
    expect(visibleNavigation(['finance.request']).some((item) => item.to === '/finance/payments')).toBe(true);
    expect(visibleNavigation(['dashboard.view']).some((item) => item.to.startsWith('/finance'))).toBe(false);
    expect(visibleNavigation(['dashboard.view']).some((item) => item.to.startsWith('/procurement') || item.to.startsWith('/inventory'))).toBe(false);
  });

  it('keeps a finance workspace out of HR, procurement, and inventory', () => {
    const items = visibleNavigation(
      ['dashboard.view', 'finance.view', 'finance.request', 'procurement.view', 'inventory.view', 'hr.view', 'employees.view', 'departments.view', 'leave.apply', 'approvals.view'],
      ['finance', 'people'],
    );
    const paths = items.map((item) => item.to);
    expect(paths).toContain('/');
    expect(paths).toContain('/finance');
    expect(paths).toContain('/finance/reports');
    expect(paths).toContain('/employees');
    expect(paths).toContain('/hr');
    expect(paths).toContain('/approvals');
    expect(paths.some((path) => path.startsWith('/procurement') || path.startsWith('/inventory') || path.startsWith('/organisation') || path.startsWith('/hr/'))).toBe(false);
  });

  it('shows profile settings and hides the employee directory without that permission', () => {
    const items = visibleNavigation(['dashboard.view', 'profile.view', 'finance.view'], ['finance', 'people']);
    expect(items.some((item) => item.to === '/settings')).toBe(true);
    expect(items.some((item) => item.to === '/employees')).toBe(false);
  });

  it('shows change requests once when a user can both request and implement', () => {
    const items = visibleNavigation(['organisation.request_change', 'organisation.implement_change']);
    expect(items.filter((item) => item.to === '/organisation/changes')).toHaveLength(1);
  });

  it('shows My payslips and My profile only to accounts linked to an employee', () => {
    const linked = visibleNavigation(['profile.view'], ['*'], true).map((item) => item.to);
    expect(linked).toEqual(expect.arrayContaining(['/my/payslips', '/my/profile']));
    const unlinked = visibleNavigation(['profile.view'], ['*'], false).map((item) => item.to);
    expect(unlinked).not.toContain('/my/payslips');
    expect(canOpenPath('/my/payslips', ['profile.view'], ['*'], true)).toBe(true);
    expect(canOpenPath('/my/payslips', ['profile.view'], ['*'], false)).toBe(false);
  });

  it('gives a person with only their own work the self-service layout', () => {
    const own = visibleNavigation(['dashboard.view', 'leave.apply', 'attendance.self', 'profile.view'], ['operations']);
    expect(isSelfServiceOnly(own)).toBe(true);
    const hr = visibleNavigation(['dashboard.view', 'leave.apply', 'hr.view'], ['hr']);
    expect(isSelfServiceOnly(hr)).toBe(false);
    expect(isSelfServiceOnly([])).toBe(false);
  });
});

describe('company modules', () => {
  const ceo = ['dashboard.view', 'farm.view', 'payroll.view', 'finance.view', 'procurement.view', 'inventory.view', 'website.view', 'legal.view_confidential', 'operations.view', 'company.modules'];

  it('hides the screens of modules the company switched off', () => {
    const paths = visibleNavigation(ceo, ['*'], true, ['finance', 'procurement']).map((item) => item.to);
    expect(paths).toContain('/finance');
    expect(paths).toContain('/procurement');
    expect(paths).toContain('/admin/modules');
    expect(paths.some((path) => path.startsWith('/farm'))).toBe(false);
    expect(paths).not.toContain('/haulage');
    expect(paths).not.toContain('/payroll');
    expect(paths).not.toContain('/my/payslips');
    expect(paths).not.toContain('/website');
    expect(paths).not.toContain('/inventory');
  });

  it('refuses a switched-off screen by address and keeps everything when modules are not given', () => {
    expect(canOpenPath('/farm/harvests', ceo, ['*'], true, ['finance'])).toBe(false);
    expect(canOpenPath('/finance', ceo, ['*'], true, ['finance'])).toBe(true);
    expect(canOpenPath('/farm/harvests', ceo, ['*'], true)).toBe(true);
  });
});
