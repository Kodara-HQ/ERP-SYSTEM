import { Suspense, useEffect, useState } from 'react';
import { Bell, ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, Sparkles } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { SiteFooter } from './SiteFooter';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canOpenPath, isSelfServiceOnly, visibleNavigation } from '../lib/navigation';

/** Sidebar groups that expand and collapse. Each opens on its own when you are on one of its pages. */
const collapsibleGroups = new Set(['Approvals', 'Procurement', 'Inventory', 'Finance', 'Operations', 'Farm Operations']);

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
  const items = visibleNavigation(permissions, workspaces, hasEmployee, user?.modules);
  const selfService = isSelfServiceOnly(items);
  const allowed = canOpenPath(location.pathname, permissions, workspaces, hasEmployee, user?.modules);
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

  const linkClass = (isActive: boolean) =>
    `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200 ${
      isActive ? 'bg-cream font-semibold text-pine' : 'text-slate-600 hover:bg-canvas hover:text-navy'
    } ${narrow ? 'lg:justify-center lg:px-0' : ''}`;
  const company = user?.company ?? null;
  const companyName = company?.name ?? 'Your company';
  const platformName = company?.platformName ?? 'WorkLedger ERP';

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-ink">
      {open ? <button className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)} type="button" /> : null}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-line bg-white text-ink transition-[transform,width] lg:static lg:translate-x-0 ${
          narrow ? 'lg:w-[84px]' : 'lg:w-72'
        } ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <Link to="/" onClick={() => setOpen(false)} className={`flex h-16 shrink-0 items-center gap-3 px-5 ${narrow ? 'lg:justify-center lg:px-0' : ''}`}>
          <img src="/brand/logo.svg" alt="" className="h-10 w-10 shrink-0 rounded-xl shadow-glow" />
          <div className={`min-w-0 leading-tight ${narrow ? 'lg:hidden' : ''}`}>
            <div className="truncate font-display text-[15px] font-semibold text-navy" title={companyName}>{companyName}</div>
            <div className="truncate text-xs text-slate-500">{selfService ? 'Employee self service' : platformName}</div>
          </div>
        </Link>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          {selfService ? (
            <div className="space-y-0.5">
              {items.map((item) => (
                <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)}
                  title={narrow ? item.label : undefined} className={({ isActive }) => linkClass(isActive)}>
                  <item.icon size={18} className="shrink-0" />
                  <span className={`flex-1 truncate ${narrow ? 'lg:hidden' : ''}`}>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ) : groups.map((group, index) => {
            const foldable = collapsibleGroups.has(group);
            const showItems = narrow || !foldable || groupOpen(group);
            return (
              <div key={group} className="mb-3">
                {narrow && index > 0 ? <div className="mx-3 mb-2 hidden border-t border-line lg:block" /> : null}
                <div className={narrow ? 'lg:hidden' : ''}>
                  {foldable ? (
                    <button type="button" onClick={() => toggleGroup(group)} aria-expanded={groupOpen(group)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 transition-colors hover:bg-canvas hover:text-slate-600">
                      <span>{group}</span>
                      <ChevronDown size={14} className={`transition-transform ${groupOpen(group) ? '' : '-rotate-90'}`} />
                    </button>
                  ) : group !== 'Overview' ? <div className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{group}</div> : null}
                </div>
                {showItems ? (
                  <div className="space-y-0.5">
                    {items.filter((item) => item.group === group).map((item) => (
                      <NavLink key={item.to + item.label} to={item.to} end={item.to === '/' || item.end === true} onClick={() => setOpen(false)}
                        title={narrow ? `${group} · ${item.label}` : undefined} className={({ isActive }) => linkClass(isActive)}>
                        <item.icon size={17} className="shrink-0" />
                        <span className={`flex-1 truncate ${narrow ? 'lg:hidden' : ''}`}>{item.label}</span>
                      </NavLink>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
        {company?.status === 'trial' && !narrow ? (
          <div className="mx-3 mb-3 rounded-2xl bg-brand-gradient p-4 text-white shadow-glow">
            <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={16} /> Free trial</div>
            <p className="mt-1 text-xs text-white/85">
              {company.trialDaysLeft === 1 ? '1 day left' : `${company.trialDaysLeft ?? 0} days left`} on the {company.plan} plan.
            </p>
            <Link to="/billing" onClick={() => setOpen(false)} className="mt-3 inline-flex h-8 items-center rounded-lg bg-white px-3 text-xs font-semibold text-pine hover:bg-cream">Choose a plan</Link>
          </div>
        ) : null}
        <button
          className={`flex shrink-0 cursor-pointer items-center gap-3 border-t border-line px-6 py-4 text-sm text-slate-500 transition-colors hover:bg-canvas hover:text-navy ${narrow ? 'lg:justify-center lg:px-0' : ''}`}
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
                      <span className="text-xs text-slate-500">{unread} unread</span>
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
                <span className="block max-w-[14rem] truncate text-xs text-slate-500">{selfService ? 'Employee' : user?.roles.join(', ')}</span>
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
