import { useSyncExternalStore } from 'react';
import { BarChart3, Bell, Briefcase, CalendarCheck, CalendarDays, DoorOpen, FileText, LayoutDashboard, ListChecks, Settings, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { NavItem } from './navigation';

/**
 * One account can hold several positions (for example the owner who is CEO and also runs HR). The
 * "Viewing as" switch in the top bar picks one: the dashboard becomes that manager's dashboard and the
 * menu shows only that manager's part of the system. It never adds access: everything shown is still
 * limited by the account's own permissions, and the CEO view shows the whole menu.
 */
export type Position = 'ceo' | 'finance' | 'hr' | 'operations' | 'legal' | 'supply' | 'admin';

const roleHomes: Record<string, Position> = {
  CEO: 'ceo',
  ACCOUNTS_OFFICER: 'finance',
  HR_MANAGER: 'hr',
  OPERATIONS_MANAGER: 'operations',
  LEGAL_AFFAIRS: 'legal',
  PROCUREMENT_OFFICER: 'supply',
  STOREKEEPER: 'supply',
  SYSTEM_ADMINISTRATOR: 'admin',
};
const order: Position[] = ['ceo', 'finance', 'hr', 'operations', 'legal', 'supply', 'admin'];

/** Menu groups each position works in, besides the personal ones (dashboard, my work, approvals, profile). */
const positionGroups: Record<Exclude<Position, 'ceo'>, string[]> = {
  finance: ['Finance', 'Payroll'],
  hr: ['HR', 'People', 'Payroll'],
  operations: ['Operations', 'Farm Operations', 'Procurement', 'Inventory'],
  legal: ['Legal'],
  supply: ['Procurement', 'Inventory'],
  admin: ['Company', 'Organisation', 'Administration', 'People'],
};
const personalGroups = new Set(['Overview', 'My work', 'Approvals', 'Settings']);

export function positionLabel(position: Position, farm = false): string {
  return {
    ceo: 'CEO', finance: 'Finance manager', hr: 'HR manager', operations: farm ? 'Production manager' : 'Operations manager',
    legal: 'Legal manager', supply: 'Procurement & stores', admin: 'System administration',
  }[position];
}

/** The positions this account holds, in a fixed order. Fewer than two means there is nothing to switch. */
export function positionsFor(roles: string[] | undefined): Position[] {
  const held = new Set((roles ?? []).map((role) => roleHomes[role]).filter((item): item is Position => Boolean(item)));
  return order.filter((item) => held.has(item));
}

const storageKey = 'workledger.viewAs';
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function setViewAs(position: Position) {
  try {
    window.localStorage.setItem(storageKey, position);
  } catch {
    // Private browsing: the choice lasts until the page reloads.
  }
  memory = position;
  listeners.forEach((listener) => listener());
}

let memory: string | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The position being viewed, or null when the account holds only one (nothing to switch). */
export function useViewAs(roles: string[] | undefined): { positions: Position[]; current: Position | null } {
  const stored = useSyncExternalStore(subscribe, () => memory ?? read(), () => null);
  const positions = positionsFor(roles);
  if (positions.length < 2) return { positions, current: null };
  const current = positions.includes(stored as Position) ? (stored as Position) : positions[0];
  return { positions, current };
}

/** The menu for the position being viewed. The CEO view, or no switch at all, keeps the full menu. */
export function itemsForPosition(items: NavItem[], position: Position | null): NavItem[] {
  if (!position || position === 'ceo') return items;
  const groups = new Set(positionGroups[position]);
  // A personal link into another manager's area (such as "Legal request" opening /legal) would show
  // that area's screens, so it is left out too.
  const elsewhere = new Set(items.filter((item) => !personalGroups.has(item.group) && !groups.has(item.group)).map((item) => item.to));
  const kept = new Set(items.filter((item) => groups.has(item.group)).map((item) => item.to));
  return items.filter((item) => groups.has(item.group) || (personalGroups.has(item.group) && (kept.has(item.to) || !elsewhere.has(item.to))));
}

/** The HR desk's menu, one flat list in the order HR works through it. */
const hrDesk: Array<{ to: string; label: string; icon: LucideIcon }> = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/hr/recruitment', label: 'Recruitment', icon: Briefcase },
  { to: '/hr/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/hr', label: 'Leave Management', icon: CalendarDays },
  { to: '/payroll', label: 'Payroll', icon: Wallet },
  { to: '/hr/contracts', label: 'Contracts & Documents', icon: FileText },
  { to: '/hr/exits', label: 'Exit Management', icon: DoorOpen },
  { to: '/hr/reports', label: 'Reports & Analytics', icon: BarChart3 },
  { to: '/approvals', label: 'Approval requests', icon: ListChecks },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/hr/settings', label: 'System Settings', icon: Settings },
];
const hrGroups = new Set(['HR', 'People', 'Payroll']);

/**
 * The flat HR menu, when the person is viewing as the HR manager or HR is the only department they
 * work in. Null otherwise. It only reorders and renames links the account can already open.
 */
export function deskMenu(items: NavItem[], position: Position | null): NavItem[] | null {
  const work = items.filter((item) => !personalGroups.has(item.group));
  const hrOnly = position == null && work.length > 0 && work.some((item) => item.group === 'HR') && work.every((item) => hrGroups.has(item.group));
  if (position !== 'hr' && !hrOnly) return null;
  return hrDesk.flatMap((entry) => {
    const found = items.find((item) => item.to === entry.to);
    return found ? [{ ...found, label: entry.label, icon: entry.icon, end: entry.to === '/' || entry.to === '/hr' ? true : found.end }] : [];
  });
}
