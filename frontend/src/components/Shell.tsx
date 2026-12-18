import { Suspense, useEffect, useState } from 'react';
import { BarChart3, Banknote, Bell, Briefcase, Building2, CheckCircle2, ChevronDown, Landmark, LogOut, Menu, Network, PanelLeftClose, PanelLeftOpen, Scale, Search, Settings, Shield, ShoppingCart, Sparkles, Tractor, Truck, Users, Warehouse, type LucideIcon } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { SiteFooter } from './SiteFooter';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canOpenPath, isSelfServiceOnly, visibleNavigation } from '../lib/navigation';
import { deskMenu, itemsForPosition, positionLabel, setViewAs, useViewAs, type Position } from '../lib/viewAs';
import { roleName } from '../lib/roles';

/** Icons and names for menu groups that hold several screens. */
const groupIcons: Record<string, LucideIcon> = {
  'My work': Briefcase,
  Company: Building2,
  Organisation: Network,
  Approvals: CheckCircle2,
  Administration: Shield,
  HR: Users,
  Procurement: ShoppingCart,
  Inventory: Warehouse,
  Finance: Landmark,
  Payroll: Banknote,
  Legal: Scale,
  Operations: Truck,
  'Farm Operations': Tractor,
  Executive: BarChart3,
  People: Users,
  Settings: Settings,
};
const groupTitles: Record<string, string> = {
  Finance: 'Financial Management',
  Legal: 'Legal Management',
  Operations: 'Haulage & Operations',
  'Farm Operations': 'Production Management',
  Procurement: 'Procurement',
  Inventory: 'Stock & Inventory',
  HR: 'Human Resources',
};
/** The small line under a one-screen menu entry. */
const groupCaptions: Record<string, string> = {
  Approvals: 'Pending approvals',
  Payroll: 'Salaries & payslips',
  Legal: 'Contracts & compliance',
  Settings: 'Your profile',
  People: 'Staff records',
  Company: 'Company profile',
  Executive: 'Reports & checks',
  Operations: 'Daily operations',
};

function Badge({ count }: { count: number }) {
  return <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-md bg-[#E5484D] px-1.5 text-[11px] font-bold text-white">{Math.min(count, 99)}</span>;
}

/** The card at the foot of the menu: fields drawn in SVG and a line for the company. */
function SidebarMotto({ company }: { company: string }) {
  return (
    <div className="relative mx-3 mb-3 hidden h-28 shrink-0 overflow-hidden rounded-2xl ring-1 ring-[#F5C542]/60 [@media(min-height:820px)]:block">
      <svg viewBox="0 0 240 112" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="motto-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8EC5FF" /><stop offset="1" stopColor="#D9F0FF" /></linearGradient>
          <linearGradient id="motto-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stopColor="#0A1B3D" stopOpacity="0" /><stop offset="1" stopColor="#0A1B3D" stopOpacity="0.85" /></linearGradient>
        </defs>
        <rect width="240" height="112" fill="url(#motto-sky)" />
        <path d="M0 52 C50 40 100 50 150 42 C190 36 220 40 240 44 L240 112 L0 112 Z" fill="#7CC36A" />
        <path d="M0 66 C60 54 120 64 180 56 C210 52 230 54 240 56 L240 112 L0 112 Z" fill="#3E9C45" />
        {Array.from({ length: 12 }, (_, index) => (
          <path key={index} d={`M${index * 22 - 10} 112 C${index * 22} 86 ${index * 22 + 6} 70 ${index * 22 + 14} 60`} stroke="#2A7A34" strokeWidth="5" fill="none" opacity="0.7" />
        ))}
        <rect width="240" height="112" fill="url(#motto-shade)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 p-3 text-center leading-tight">
        <div className="font-display text-[15px] font-bold italic text-white drop-shadow">Growing Together,</div>
        <div className="line-clamp-2 font-display text-[13px] font-bold italic leading-snug text-[#F5C542] drop-shadow" title={company}>A Stronger {company}</div>
      </div>
    </div>
  );
}


interface SearchResponse {
  data: Record<string, { id: number; label: string }[]>;
}

export interface Notification {
  id: number;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationResponse {
  data: Notification[];
  meta: { unread: number };
}

export function notificationTarget(note: Notification): string | null {
  switch (note.entityType) {
    case 'approval_request':
      return note.entityId ? `/approvals/${note.entityId}` : '/approvals';
    case 'approval_delegation':
      return '/approvals';
    case 'organisational_change_request':
      return '/organisation/changes';
    case 'user':
      return '/admin/users';
    default:
      return null;
  }
}

export function timeAgo(value: string): string {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(value).toLocaleDateString();
}

function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
}

const searchTargets: Record<string, (id: number) => string> = {
  employees: (id) => `/employees/${id}`,
  departments: () => '/organisation/departments',
  positions: () => '/organisation/positions',
  approvals: (id) => `/approvals/${id}`,
  vacancies: () => '/hr/recruitment',
  suppliers: () => '/procurement/suppliers',
  items: () => '/inventory',
  accounts: () => '/finance',
};

export function Shell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  /** Phone and tablet: the sidebar slides over the page. */
  const [open, setOpen] = useState(false);
  /** Desktop: the sidebar folds down to an icon strip. Remembered between visits. */
  const [rail, setRail] = useState<boolean>(() => readStored('bajogo.nav.rail', false));
  const [query, setQuery] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const permissions = user?.permissions ?? [];
  const workspaces = user?.workspaces ?? [];
  const hasEmployee = user?.employeeId != null;
  const view = useViewAs(user?.roles);
  const farm = (user?.modules ?? ['farm']).includes('farm');
  const items = itemsForPosition(visibleNavigation(permissions, workspaces, hasEmployee, user?.modules), view.current);
  const selfService = isSelfServiceOnly(items);
  // The HR desk gets one flat menu in the order HR works; other views keep the grouped menu.
  const desk = selfService ? null : deskMenu(items, view.current);
  // A page outside the position being viewed sends you back to that position's dashboard.
  const inView = location.pathname === '/' || items.some((item) => location.pathname === item.to || (item.to !== '/' && location.pathname.startsWith(`${item.to}/`)))
    || ['/welcome', '/privacy', '/terms', '/settings'].includes(location.pathname);
  const allowed = canOpenPath(location.pathname, permissions, workspaces, hasEmployee, user?.modules) && inView;
  const groups = [...new Set(items.map((item) => item.group))];
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => readStored('bajogo.nav.collapsed', {}));
  // The group holding the current page; the longest matching link wins (so /farm/daily belongs to Farm Operations).
  const activeGroup = items
    .filter((item) => location.pathname === item.to || (item.to !== '/' && location.pathname.startsWith(`${item.to}/`)))
    .sort((left, right) => right.to.length - left.to.length)[0]?.group;
  // Groups start closed, except the one you are working in. Opening or closing one is remembered.
  const groupOpen = (group: string) => (collapsed[group] === undefined ? group === activeGroup : !collapsed[group]);
  function remember(next: Record<string, boolean>) {
    setCollapsed(next);
    store('bajogo.nav.collapsed', next);
  }
  function toggleGroup(group: string) {
    remember({ ...collapsed, [group]: groupOpen(group) });
  }
  function toggleRail() {
    setRail((value) => {
      store('bajogo.nav.rail', !value);
      return !value;
    });
  }
  // Moving to a page always shows its group, even if it was closed earlier.
  useEffect(() => {
    if (activeGroup && collapsed[activeGroup]) remember({ ...collapsed, [activeGroup]: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup, location.pathname]);
  // The icon strip is a desktop feature. On small screens the full menu always slides in.
  const narrow = rail && !open;
  const search = useQuery({
    queryKey: ['search', query],
    enabled: !selfService && query.trim().length >= 2,
    queryFn: () => api<SearchResponse>(`/v1/search?q=${encodeURIComponent(query.trim())}`),
  });
  const notes = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<NotificationResponse>('/v1/notifications'),
  });
  const unread = notes.data?.meta.unread ?? 0;
  const displayName = user?.employeeName || user?.username || '';

  async function openNotification(note: Notification) {
    setNotesOpen(false);
    const target = notificationTarget(note);
    if (target) navigate(target);
    if (!note.isRead) {
      await api(`/v1/notifications/${note.id}/read`, { method: 'POST' });
      await notes.refetch();
    }
  }

  /** Top-level menu entries: white on navy, a green pill for the page you are on. */
  const topClass = (isActive: boolean) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition-colors ${
      isActive ? 'bg-gradient-to-r from-[#1E9E46] to-[#28B551] text-white shadow-[0_8px_20px_rgba(30,158,70,0.35)]' : 'text-white/95 hover:bg-white/[0.07]'
    }`;
  const railClass = (isActive: boolean) =>
    `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors lg:justify-center lg:px-0 ${
      isActive ? 'bg-gradient-to-r from-[#1E9E46] to-[#28B551] text-white' : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
    }`;
  const roleLabel = (user?.roles ?? []).map(roleName).join(', ');
  // The red count on Approvals: requests waiting for this person's decision.
  const approvalCount = useQuery({
    queryKey: ['approvals', 'summary'],
    enabled: permissions.includes('approvals.view'),
    queryFn: () => api<{ data: { inbox: number; mine: number } }>('/v1/approvals/summary'),
    refetchInterval: 60_000,
  });
  const waiting = approvalCount.data?.data.inbox ?? 0;

  const company = user?.company ?? null;
  const companyName = company?.name ?? 'Your company';
  const platformName = company?.platformName ?? 'WorkLedger ERP';

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-ink">
      {open ? <button className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)} type="button" /> : null}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[17.5rem] shrink-0 flex-col bg-[linear-gradient(180deg,#0A1B3D_0%,#0C2250_60%,#0A1B3D_100%)] text-white shadow-[4px_0_24px_rgba(10,27,61,0.25)] transition-[transform,width] lg:static lg:translate-x-0 ${
          narrow ? 'lg:w-[84px]' : 'lg:w-[17.5rem]'
        } ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <Link to="/" onClick={() => setOpen(false)} className={`flex shrink-0 items-center gap-3 px-5 pb-4 pt-5 ${narrow ? 'lg:justify-center lg:px-0' : ''}`}>
          <img src="/brand/logo.svg" alt="" className="h-12 w-12 shrink-0 rounded-xl bg-white/95 p-1 shadow-[0_6px_18px_rgba(0,0,0,0.25)]" />
          <div className={`min-w-0 leading-tight ${narrow ? 'lg:hidden' : ''}`}>
            <div className="line-clamp-2 font-display text-[17px] font-bold uppercase leading-[1.1] tracking-wide text-white" title={companyName}>{companyName}</div>
            <div className="mt-1 truncate text-xs font-semibold italic text-[#F5C542]">{selfService ? 'Employee self service' : platformName}</div>
          </div>
        </Link>

        <Link to="/settings" onClick={() => setOpen(false)} title="Your profile"
          className={`mx-3 mb-3 flex shrink-0 items-center gap-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10 transition-colors hover:bg-white/10 ${narrow ? 'lg:mx-auto lg:justify-center lg:bg-transparent lg:p-1 lg:ring-0' : ''}`}>
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#28B551] to-[#1F6FEB] text-sm font-bold text-white ring-2 ring-white/80">
            {initials(displayName)}
          </span>
          <span className={`min-w-0 flex-1 leading-tight ${narrow ? 'lg:hidden' : ''}`}>
            <span className="block truncate text-[15px] font-bold text-white">{displayName}</span>
            <span className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-[#5FD37E]">
              <span className="truncate">{selfService ? 'Employee' : roleLabel}</span>
              <ChevronDown size={14} className="shrink-0" />
            </span>
          </span>
        </Link>

        <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="Main menu">
          {narrow ? (
            <div className="space-y-1">
              {(desk ?? items).map((item) => (
                <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)}
                  title={`${item.group} · ${item.label}`} className={({ isActive }) => railClass(isActive)}>
                  <item.icon size={20} className="shrink-0" />
                  <span className="flex-1 truncate lg:hidden">{item.label}</span>
                  {item.to === '/approvals' && waiting > 0 ? <span className="absolute right-1.5 top-1 h-2.5 w-2.5 rounded-full bg-[#E5484D] ring-2 ring-[#0B1F47]" /> : null}
                </NavLink>
              ))}
            </div>
          ) : desk ? (
            <div className="space-y-1">
              {desk.map((item) => (
                <NavLink key={item.to + item.label} to={item.to} end={item.end === true} onClick={() => setOpen(false)} className={({ isActive }) => topClass(isActive)}>
                  <item.icon size={20} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.to === '/approvals' ? (waiting > 0 ? <Badge count={waiting} /> : null) : null}
                  {item.to === '/notifications' ? (unread > 0 ? <Badge count={unread} /> : null) : null}
                </NavLink>
              ))}
            </div>
          ) : selfService ? (
            <div className="space-y-1">
              {items.map((item) => (
                <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)} className={({ isActive }) => topClass(isActive)}>
                  <item.icon size={21} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ) : groups.map((group) => {
            const members = items.filter((item) => item.group === group);
            // Overview links and one-screen groups sit at the top level, with the group as a caption.
            if (group === 'Overview' || members.length === 1) {
              return (
                <div key={group} className="space-y-1 pb-1">
                  {members.map((item) => (
                    <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)} className={({ isActive }) => topClass(isActive)}>
                      <item.icon size={21} className="shrink-0" />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate">{item.to === '/' ? 'Dashboard' : item.label}</span>
                        {group !== 'Overview' ? <span className="block truncate text-xs font-normal opacity-75">{groupCaptions[group] ?? group}</span> : null}
                      </span>
                      {item.to === '/approvals' && waiting > 0 ? <Badge count={waiting} /> : null}
                    </NavLink>
                  ))}
                </div>
              );
            }
            const expanded = groupOpen(group);
            const GroupIcon = groupIcons[group] ?? members[0].icon;
            const holdsPage = group === activeGroup;
            return (
              <div key={group} className="pb-1">
                <button type="button" onClick={() => toggleGroup(group)} aria-expanded={expanded}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold transition-colors ${holdsPage && !expanded ? 'bg-white/10 text-white' : 'text-white/95 hover:bg-white/[0.07]'}`}>
                  <GroupIcon size={21} className="shrink-0" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate">{groupTitles[group] ?? group}</span>
                    {!expanded ? <span className="block truncate text-xs font-normal text-white/65">{members.slice(0, 2).map((item) => item.label).join(' & ')}</span> : null}
                  </span>
                  {members.some((item) => item.to === '/approvals') && waiting > 0 ? <Badge count={waiting} /> : null}
                  <ChevronDown size={16} className={`shrink-0 text-white/70 transition-transform ${expanded ? '' : '-rotate-90'}`} />
                </button>
                {expanded ? (
                  <div className="ml-[22px] mt-0.5 space-y-0.5 border-l border-white/20 pl-3">
                    {members.map((item) => (
                      <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)}
                        className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors ${isActive ? 'bg-gradient-to-r from-[#1E9E46] to-[#28B551] font-semibold text-white shadow-[0_6px_16px_rgba(30,158,70,0.35)]' : 'text-white/80 hover:bg-white/[0.07] hover:text-white'}`}>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.to === '/approvals' && waiting > 0 ? <Badge count={waiting} /> : null}
                      </NavLink>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {company?.status === 'trial' && !narrow ? (
          <div className="mx-3 mb-3 shrink-0 rounded-2xl bg-white/[0.08] p-4 text-white ring-1 ring-white/15">
            <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={16} className="text-[#F5C542]" /> Free trial</div>
            <p className="mt-1 text-xs text-white/80">
              {company.trialDaysLeft === 1 ? '1 day left' : `${company.trialDaysLeft ?? 0} days left`} on the {company.plan} plan.
            </p>
            <Link to="/billing" onClick={() => setOpen(false)} className="mt-3 inline-flex h-8 items-center rounded-lg bg-[#28B551] px-3 text-xs font-semibold text-white hover:bg-[#1E9E46]">Choose a plan</Link>
          </div>
        ) : !narrow ? <SidebarMotto company={companyName} /> : null}

        <button
          className={`flex shrink-0 cursor-pointer items-center gap-3 border-t border-white/10 px-6 py-3.5 text-sm text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white ${narrow ? 'lg:justify-center lg:px-0' : ''}`}
          onClick={() => signOut().then(() => navigate('/login'))}
          title="Sign out"
          type="button"
        >
          <LogOut size={17} /> <span className={narrow ? 'lg:hidden' : ''}>Sign out</span>
        </button>
      </aside>

      <div className="flex h-screen min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-white/80 px-4 backdrop-blur-md sm:px-6">
          <button className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl text-slate-600 hover:bg-canvas lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu" type="button">
            <Menu size={18} />
          </button>
          <button className="hidden h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-xl text-slate-600 hover:bg-canvas lg:grid" onClick={toggleRail}
            aria-label={rail ? 'Expand menu' : 'Collapse menu'} title={rail ? 'Expand menu' : 'Collapse menu'} type="button">
            {rail ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          {selfService ? (
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">ESS</div>
              <div className="truncate text-sm font-semibold text-navy">Employee Self Service Portal</div>
            </div>
          ) : (
            <div className="relative hidden w-full max-w-md md:block">
              <Search className="pointer-events-none absolute left-3 top-3 text-slate-400" size={16} />
              <input
                className="h-10 w-full rounded-xl border border-line bg-canvas pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand-blue focus:bg-white focus:ring-4 focus:ring-brand-blue/10"
                placeholder="Search employees, departments, suppliers, stock, accounts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Global search"
              />
              {query.trim().length >= 2 && search.data ? (
                <div className="absolute mt-1 w-full rounded-xl border border-line bg-white p-2 shadow-lift">
                  {Object.entries(search.data.data).flatMap(([type, rows]) => rows.map((row) => (
                    <button
                      key={`${type}-${row.id}`}
                      className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-canvas"
                      onClick={() => {
                        setQuery('');
                        const target = searchTargets[type];
                        if (target) navigate(target(row.id));
                      }}
                      type="button"
                    >
                      <span className="mr-2 text-[11px] uppercase tracking-wide text-slate-400">{type.slice(0, -1)}</span>
                      {row.label}
                    </button>
                  )))}
                  {Object.values(search.data.data).every((rows) => rows.length === 0) ? <div className="px-2 py-2 text-sm text-slate-500">No matching records.</div> : null}
                </div>
              ) : null}
            </div>
          )}
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {view.current ? (
              <label className="flex items-center gap-2 rounded-xl border border-line bg-white py-1 pl-3 pr-1 shadow-sm" title="See the system as each manager sees it">
                <span className="hidden text-[11px] font-semibold uppercase tracking-wide text-slate-500 xl:inline">Viewing as</span>
                <select
                  className="h-8 cursor-pointer rounded-lg border-0 bg-canvas pl-2 pr-8 text-sm font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                  value={view.current}
                  onChange={(event) => { setViewAs(event.target.value as Position); navigate('/'); }}
                  aria-label="View the system as"
                >
                  {view.positions.map((item) => <option key={item} value={item}>{`${positionLabel(item, farm)} dashboard`}</option>)}
                </select>
              </label>
            ) : null}
            <div className="relative">
              <button className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-xl text-slate-600 hover:bg-canvas" onClick={() => setNotesOpen((value) => !value)}
                aria-label={`Notifications, ${unread} unread`} title="Notifications" type="button">
                <Bell size={18} />
                {unread > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {Math.min(unread, 99)}
                  </span>
                ) : null}
              </button>
              {notesOpen ? (
                <>
                  <button className="fixed inset-0 z-10 cursor-default" aria-label="Close notifications" onClick={() => setNotesOpen(false)} type="button" />
                  <div className="fixed inset-x-3 top-[4.5rem] z-20 flex max-h-[70vh] flex-col rounded-2xl border border-line bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 shadow-lift">
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                      <span className="text-sm font-semibold text-navy">Notifications</span>
                      <Link to="/notifications" onClick={() => setNotesOpen(false)} className="text-xs font-semibold text-pine hover:underline">{unread} unread · See all</Link>
                    </div>
                    <div className="overflow-y-auto p-2">
                      {(notes.data?.data ?? []).length === 0 ? <div className="px-2 py-3 text-sm text-slate-500">No notifications.</div> : null}
                      {notes.data?.data.map((note) => (
                        <button
                          key={note.id}
                          className={`flex w-full gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas focus:bg-canvas focus:outline-none ${note.isRead ? '' : 'bg-cream/70'}`}
                          onClick={() => openNotification(note)}
                          type="button"
                        >
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${note.isRead ? 'bg-transparent' : 'bg-brass'}`} />
                          <span className="min-w-0 flex-1">
                            <span className={`block text-sm ${note.isRead ? 'font-medium text-slate-600' : 'font-semibold text-ink'}`}>{note.title}</span>
                            <span className="block break-words text-xs text-slate-600">{note.body}</span>
                            <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(note.createdAt)}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
            <Link className="flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 hover:bg-canvas sm:ml-1" to="/settings" title="Your profile">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-gradient text-xs font-bold text-white">
                {initials(displayName)}
              </span>
              <span className="hidden min-w-0 text-left leading-tight sm:block">
                <span className="block truncate text-sm font-semibold text-navy">{displayName}</span>
                <span className="block max-w-[14rem] truncate text-xs text-slate-500">{selfService ? 'Employee' : view.current ? `Viewing as ${positionLabel(view.current, farm)}` : roleLabel}</span>
              </span>
            </Link>
            <button className="grid h-9 w-9 cursor-pointer place-items-center rounded-xl text-slate-600 hover:bg-canvas" title="Sign out" aria-label="Sign out"
              onClick={() => signOut().then(() => navigate('/login'))} type="button">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="flex-1 px-4 py-6 md:px-6 lg:px-8">
            {allowed ? <Suspense fallback={<PageLoading />}><Outlet /></Suspense> : <Navigate to="/" replace />}
          </div>
          <SiteFooter />
        </main>
      </div>
    </div>
  );
}

/** Shown for the moment a page's code is still arriving. Most pages are already fetched in the background. */
function PageLoading() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading page">
      <div className="h-7 w-56 animate-pulse rounded bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  );
}
