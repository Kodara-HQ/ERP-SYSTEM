import type { ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Boxes,
  Calculator,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileBarChart,
  FileText,
  Gavel,
  Landmark,
  Leaf,
  ListChecks,
  MessageSquareText,
  PackageCheck,
  PieChart as PieIcon,
  Receipt,
  Scale,
  Settings,
  ShieldAlert,
  Sprout,
  Target,
  Tractor,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Wheat,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/* ----------------------------------------------------------------------------------------------
 * Manager dashboards: Finance, Legal and Production. One visual language for all three:
 * a welcome header, four pastel headline cards with a sparkline, navy-titled panels,
 * status pills and a grid of quick actions. Every figure comes from /v1/dashboard/summary.
 * -------------------------------------------------------------------------------------------- */

export interface FinanceDetail {
  year: number;
  receivables: number;
  payables: number;
  expenseByDepartment: { department: string; amount: number }[];
  recent?: { id: number; reference: string; date: string; description: string; type: 'income' | 'expense'; amount: number }[];
}
export interface LegalDetail {
  active: number;
  newThisMonth: number;
  openRisks: number;
  highRisks: number;
  overdueObligations: number;
  byType: { type: string; total: number }[];
  trend: { month: string; label: string; opened: number; expiring: number }[];
  matters: { id: number; title: string; type: string; status: string; counterparty: string; dueOn: string | null }[];
  obligations: { id: number; description: string; dueOn: string; status: string; type: string; reference: string }[];
  activity: { kind: 'comment' | 'document'; text: string; at: string }[];
}
export interface ProductionDetail {
  trend: { month: string; label: string; outputKg: number; targetKg: number }[];
  farms: { farm: string; kg: number }[];
  crops: { crop: string; thisMonthKg: number; lastMonthKg: number; totalKg: number }[];
  trips: { thisMonth: number; lastMonth: number; inTransit: number };
  activeFarms: number;
  stock: { id: number; name: string; unit: string; onHand: number; low: boolean; out: boolean }[];
  recent: { date: string; activity: string; quantityKg: number | null; status: string }[];
}
export interface InboxItem { id: number; referenceNumber: string; title: string; workflowName: string; amount: number | null; currencyCode: string; submittedAt: string | null }

export interface ManagerData {
  approvals?: { mine: number; inbox: number };
  finance?: { pendingPayments: number; openPayables: number; openReceivables: number };
  financeTrend?: { month: string; label: string; income: number; expense: number }[];
  financeDetail?: FinanceDetail;
  legal?: { pendingReviews: number; expiring: number };
  legalDetail?: LegalDetail;
  productionDetail?: ProductionDetail;
  inventory?: { belowReorder: number };
}

export interface Viewer { name: string; role: string; company: string }

const navyBar = '#0B2350';
const green = '#1E9E46';
const blue = '#1F6FEB';
const amber = '#F59E0B';
const violet = '#7C3AED';
const red = '#E5484D';

const monthsLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const whole = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 0 });
const compact = (value: number) => value.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 });
function money(currency: string, value: number, short = false) {
  const amount = short ? compact(value) : value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return `${currency ? `${currency} ` : ''}${amount}`;
}
/** Harvests are kept in kilograms; dashboards speak in metric tonnes once there is a tonne or more. */
function weight(kg: number) {
  if (Math.abs(kg) >= 1000) return `${(kg / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} MT`;
  return `${whole(kg)} kg`;
}
const tonnes = (kg: number) => Math.round(kg / 100) / 10;
function change(current: number, previous: number | undefined): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
function shortDate(value: string | null) {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return `${day} ${monthsShort[month - 1]} ${year}`;
}
function relative(value: string) {
  const date = new Date(value);
  const today = new Date();
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  return `${date.getDate()} ${monthsShort[date.getMonth()]} ${date.getFullYear()}, ${time}`;
}
const titleCase = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

/* ------------------------------------------------ building blocks ------------------------------------------------ */

/** Fields and hills drawn in SVG, so the header carries no company's photographs. */
function FieldScene() {
  return (
    <svg viewBox="0 0 520 150" preserveAspectRatio="xMaxYMid slice" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[62%] md:block" aria-hidden="true">
      <defs>
        <linearGradient id="mgr-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#DCEBFF" /><stop offset="1" stopColor="#F6FAFF" stopOpacity="0" /></linearGradient>
        <linearGradient id="mgr-fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width="520" height="150" fill="url(#mgr-sky)" />
      <circle cx="440" cy="34" r="18" fill="#FFD66B" opacity="0.85" />
      <path d="M0 96 C90 70 170 84 250 74 C330 64 420 58 520 70 L520 150 L0 150 Z" fill="#8FCB6B" />
      <path d="M0 112 C110 92 210 104 300 94 C390 84 460 88 520 92 L520 150 L0 150 Z" fill="#4DAA4A" />
      <path d="M0 130 C120 116 240 126 340 116 C420 108 480 110 520 112 L520 150 L0 150 Z" fill="#2E8B3A" />
      {Array.from({ length: 9 }, (_, index) => (
        <path key={index} d={`M${170 + index * 40} 150 L${250 + index * 30} 100`} stroke="#3F9A41" strokeWidth="3" opacity="0.55" />
      ))}
      <g transform="translate(120 52)">
        <rect x="-3" y="18" width="6" height="30" fill="#6B4F2A" />
        <circle cx="0" cy="12" r="20" fill="#2F7D32" />
        <circle cx="-14" cy="20" r="13" fill="#3C9440" />
        <circle cx="14" cy="20" r="13" fill="#3C9440" />
      </g>
      <g transform="translate(340 70)" fill="#1F3B2B">
        <rect x="0" y="10" width="44" height="18" rx="3" fill="#E0A21B" />
        <rect x="26" y="-4" width="20" height="16" rx="2" fill="#E0A21B" />
        <rect x="30" y="0" width="12" height="8" fill="#BFE3FF" />
        <circle cx="10" cy="32" r="10" fill="#26302B" /><circle cx="10" cy="32" r="4" fill="#9AA5A0" />
        <circle cx="40" cy="34" r="7" fill="#26302B" /><circle cx="40" cy="34" r="3" fill="#9AA5A0" />
      </g>
      <rect width="520" height="150" fill="url(#mgr-fade)" />
    </svg>
  );
}

export function ManagerHeader({ viewer, badge, badgeIcon: BadgeIcon, title }: { viewer: Viewer; badge: string; badgeIcon: LucideIcon; title: string }) {
  const now = new Date();
  return (
    <header className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <FieldScene />
      <div className="relative flex flex-wrap items-start justify-between gap-4 px-5 pb-5 pt-5 sm:px-7">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B2350] sm:text-[28px]">Welcome, {viewer.name}</h1>
          <p className="mt-0.5 text-sm font-medium text-slate-600">{viewer.role}{viewer.company ? ` – ${viewer.company}` : ''}</p>
        </div>
        <span className="relative inline-flex items-center gap-2 rounded-xl border border-line bg-white/90 px-3.5 py-2 text-sm font-semibold text-[#0B2350] shadow-card backdrop-blur">
          <CalendarDays size={16} className="text-blue-600" /> {monthsLong[now.getMonth()]} {now.getFullYear()}
        </span>
      </div>
      <div className="relative flex flex-wrap items-center gap-4 px-5 pb-5 sm:px-7">
        <span className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#1E9E46] to-[#28B551] px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(30,158,70,0.3)]">
          <BadgeIcon size={18} /> {badge}
        </span>
        <span className="hidden h-8 w-px bg-line sm:block" />
        <h2 className="font-display text-xl font-bold text-[#0B2350] sm:text-2xl">{title}</h2>
      </div>
    </header>
  );
}

type Tone = 'green' | 'red' | 'blue' | 'amber' | 'violet';
const tones: Record<Tone, { card: string; icon: string; stroke: string; fill: string }> = {
  green: { card: 'bg-gradient-to-br from-[#E8F7EC] to-[#F6FCF7] border-[#CBEBD4]', icon: 'bg-[#1E9E46]', stroke: green, fill: '#1E9E4626' },
  red: { card: 'bg-gradient-to-br from-[#FDE8E8] to-[#FFF6F6] border-[#F6CFCF]', icon: 'bg-[#E5484D]', stroke: red, fill: '#E5484D22' },
  blue: { card: 'bg-gradient-to-br from-[#E6F0FF] to-[#F5F9FF] border-[#CFE0FB]', icon: 'bg-[#1F6FEB]', stroke: blue, fill: '#1F6FEB22' },
  amber: { card: 'bg-gradient-to-br from-[#FFF1DE] to-[#FFFAF2] border-[#F8DDB5]', icon: 'bg-[#F59E0B]', stroke: amber, fill: '#F59E0B22' },
  violet: { card: 'bg-gradient-to-br from-[#F1EAFE] to-[#FAF7FF] border-[#E0D2FB]', icon: 'bg-[#7C3AED]', stroke: violet, fill: '#7C3AED22' },
};

function Sparkline({ values, tone }: { values: number[]; tone: Tone }) {
  if (values.length < 2 || values.every((value) => value === values[0])) {
    const flat = 'M0 30 C25 26 45 32 70 24 S110 14 120 10';
    return (
      <svg viewBox="0 0 120 40" className="h-10 w-28" aria-hidden="true">
        <path d={`${flat} L120 40 L0 40 Z`} fill={tones[tone].fill} /><path d={flat} fill="none" stroke={tones[tone].stroke} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values.map((value, index) => [(index / (values.length - 1)) * 120, 36 - ((value - min) / (max - min || 1)) * 30]);
  const line = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 120 40" className="h-10 w-28" aria-hidden="true">
      <path d={`${line} L120 40 L0 40 Z`} fill={tones[tone].fill} />
      <path d={line} fill="none" stroke={tones[tone].stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface Headline { label: string; value: string; note: string; change?: number | null; upIsGood?: boolean; icon: LucideIcon; tone: Tone; spark?: number[]; to?: string }

function HeadlineCard({ card, canOpen }: { card: Headline; canOpen: (path: string) => boolean }) {
  const up = (card.change ?? 0) >= 0;
  const good = card.upIsGood === false ? !up : up;
  const body = (
    <>
      <div className="flex items-start gap-4">
        <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-full text-white shadow-md ${tones[card.tone].icon}`}><card.icon size={26} /></span>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold leading-tight text-[#0B2350]">{card.label}</div>
          <div className="mt-1 truncate font-display text-[26px] font-bold leading-tight tracking-tight text-[#0B2350] tabular-nums">{card.value}</div>
        </div>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0 text-[13px] text-slate-600">
          {card.change != null ? (
            <span className={`mr-1 font-semibold ${good ? 'text-[#15803D]' : 'text-[#C0262D]'}`}>{up ? '▲' : '▼'} {up ? '+' : ''}{card.change}%</span>
          ) : null}
          <span>{card.note}</span>
        </div>
        <Sparkline values={card.spark ?? []} tone={card.tone} />
      </div>
    </>
  );
  const className = `block rounded-2xl border p-4 shadow-card sm:p-5 ${tones[card.tone].card}`;
  return card.to && canOpen(card.to)
    ? <Link to={card.to} className={`${className} transition hover:-translate-y-0.5 hover:shadow-lift`}>{body}</Link>
    : <article className={className}>{body}</article>;
}

export function Headlines({ cards, canOpen }: { cards: Headline[]; canOpen: (path: string) => boolean }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <HeadlineCard key={card.label} card={card} canOpen={canOpen} />)}</div>;
}

export function NavyPanel({ icon: Icon, title, count, action, children, className = '' }: { icon: LucideIcon; title: string; count?: number; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card ${className}`}>
      <header className="flex items-center gap-3 px-4 py-3 text-white sm:px-5" style={{ background: `linear-gradient(90deg, ${navyBar}, #12306B)` }}>
        <Icon size={20} className="shrink-0 text-[#7CD992]" />
        <h3 className="min-w-0 flex-1 truncate font-display text-[17px] font-semibold">{title}{count ? <span className="ml-2 rounded-md bg-[#E5484D] px-1.5 py-0.5 align-middle text-xs font-bold">{count}</span> : null}</h3>
        {action}
      </header>
      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-5">{children}</div>
    </article>
  );
}

export function ViewAllLink({ to, canOpen }: { to: string; canOpen: (path: string) => boolean }) {
  if (!canOpen(to)) return null;
  return <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-white/90 hover:text-white">View All <ArrowRight size={15} /></Link>;
}

function PeriodChip({ text = 'Last 6 Months' }: { text?: string }) {
  return <span className="shrink-0 rounded-lg border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white">{text}</span>;
}

const pillTones: Record<string, string> = {
  completed: 'bg-[#DCF5E3] text-[#15803D]', posted: 'bg-[#DCF5E3] text-[#15803D]', income: 'bg-[#DCF5E3] text-[#15803D]', in_stock: 'bg-[#DCF5E3] text-[#15803D]', on_track: 'bg-[#DCF5E3] text-[#15803D]', met: 'bg-[#DCF5E3] text-[#15803D]', approved: 'bg-[#DCF5E3] text-[#15803D]', executed: 'bg-[#DCF5E3] text-[#15803D]',
  in_progress: 'bg-[#E0ECFF] text-[#1D4ED8]', review: 'bg-[#E0ECFF] text-[#1D4ED8]', in_review: 'bg-[#E0ECFF] text-[#1D4ED8]', planned: 'bg-[#E0ECFF] text-[#1D4ED8]', awaiting_ceo: 'bg-[#EDE5FE] text-[#6D28D9]',
  pending: 'bg-[#FFF1D6] text-[#B45309]', open: 'bg-[#FFF1D6] text-[#B45309]', low_stock: 'bg-[#FFE7D1] text-[#C2410C]', returned: 'bg-[#FFF1D6] text-[#B45309]', draft: 'bg-slate-100 text-slate-600',
  expense: 'bg-[#FDE3E3] text-[#C0262D]', overdue: 'bg-[#FDE3E3] text-[#C0262D]', out_of_stock: 'bg-[#FDE3E3] text-[#C0262D]', rejected: 'bg-[#FDE3E3] text-[#C0262D]', cancelled: 'bg-slate-100 text-slate-600',
};
export function Pill({ status, label }: { status: string; label?: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${pillTones[status] ?? 'bg-slate-100 text-slate-600'}`}>{label ?? titleCase(status)}</span>;
}

export interface Action { label: string; to: string; icon: LucideIcon; tone: Tone }
const actionTones: Record<Tone, string> = {
  green: 'bg-[#E3F6E8] text-[#15803D] ring-[#CBEBD4]',
  blue: 'bg-[#E3EEFF] text-[#1D4ED8] ring-[#CFE0FB]',
  amber: 'bg-[#FFF0DB] text-[#B45309] ring-[#F8DDB5]',
  violet: 'bg-[#EFE7FE] text-[#6D28D9] ring-[#E0D2FB]',
  red: 'bg-[#FDE8E8] text-[#C0262D] ring-[#F6CFCF]',
};
export function QuickActions({ actions, canOpen }: { actions: Action[]; canOpen: (path: string) => boolean }) {
  const open = actions.filter((action) => canOpen(action.to));
  return (
    <NavyPanel icon={Zap} title="Quick Actions">
      {open.length === 0 ? <Quiet text="No shortcuts for your role yet." /> : (
        <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-3">
          {open.map((action) => (
            <Link key={action.label} to={action.to} className={`flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl px-2 py-3 text-center text-[13px] font-bold leading-tight ring-1 transition hover:-translate-y-0.5 hover:shadow-card ${actionTones[action.tone]}`}>
              <action.icon size={26} /> {action.label}
            </Link>
          ))}
        </div>
      )}
    </NavyPanel>
  );
}

export function Quiet({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center text-sm text-slate-500">
      <CheckCircle2 size={26} className="text-[#7CBF8E]" /> {text}
    </div>
  );
}

function Donut({ slices, centre, caption, format }: { slices: { label: string; value: number; color: string }[]; centre: string; caption: string; format: (value: number) => string }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  return (
    <div className="flex flex-1 flex-wrap items-center justify-center gap-5">
      <div className="relative h-52 w-52 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="label" innerRadius="46%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={3} isAnimationActive={false}
              label={({ cx, cy, midAngle, innerRadius, outerRadius, value }) => {
                const share = total ? Math.round((Number(value) / total) * 100) : 0;
                if (share < 6) return null;
                const radius = Number(innerRadius) + (Number(outerRadius) - Number(innerRadius)) / 2;
                const x = Number(cx) + radius * Math.cos((-Number(midAngle) * Math.PI) / 180);
                const y = Number(cy) + radius * Math.sin((-Number(midAngle) * Math.PI) / 180);
                return <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={700}>{share}%</text>;
              }}
              labelLine={false}>
              {slices.map((slice) => <Cell key={slice.label} fill={slice.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div className="rounded-full bg-white px-2 leading-tight">
            <div className="font-display text-base font-bold text-[#0B2350]">{centre}</div>
            <div className="text-xs text-slate-500">{caption}</div>
          </div>
        </div>
      </div>
      <ul className="grid min-w-[9rem] gap-3">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-start gap-2.5">
            <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: slice.color }} />
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-[#0B2350]">{slice.label}</span>
              <span className="block text-sm text-slate-600 tabular-nums">{format(slice.value)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChartTip({ active, payload, label, format }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string; format: (value: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-card">
      <div className="mb-1 font-semibold text-[#0B2350]">{label && /^\d{4}-\d{2}$/.test(label) ? axisMonth(label) : label}</div>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center gap-2 text-slate-600">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: entry.color }} />{entry.name}
          <span className="ml-auto pl-3 font-semibold tabular-nums text-[#0B2350]">{format(entry.value)}</span>
        </div>
      ))}
    </div>
  );
}

const axis = { tick: { fontSize: 12, fill: '#334155' }, axisLine: false, tickLine: false } as const;
const greenBar = 'url(#mgr-green)';
const blueBar = 'url(#mgr-blue)';
/** Long month names on the axis read like the designs: "Jul 2026". */
const axisMonth = (key: string) => {
  const [year, month] = key.split('-').map(Number);
  return `${monthsShort[month - 1]} ${year}`;
};

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-4 -my-4 overflow-x-auto sm:-mx-5 sm:-my-5">
      <table className="w-full min-w-[26rem] text-left text-sm xl:min-w-0">
        <thead className="bg-[#F3F6FB] text-[13px] font-bold text-[#0B2350]"><tr>{head.map((cell) => <th key={cell} className="whitespace-nowrap px-3 py-2.5 sm:px-4">{cell}</th>)}</tr></thead>
        <tbody className="divide-y divide-line text-slate-700">{children}</tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------ finance ------------------------------------------------ */

export function FinanceManagerDashboard({ data, currency, viewer, canOpen, inbox }: { data: ManagerData; currency: string; viewer: Viewer; canOpen: (path: string) => boolean; inbox: InboxItem[] }) {
  const trend = data.financeTrend ?? [];
  const month = trend[trend.length - 1];
  const previous = trend[trend.length - 2];
  const profits = trend.map((row) => row.income - row.expense);
  const detail = data.financeDetail;
  const pending = data.approvals?.inbox ?? 0;

  const cards: Headline[] = [
    { label: 'Total Revenue', value: money(currency, month?.income ?? 0), change: change(month?.income ?? 0, previous?.income), note: 'vs last month', icon: TrendingUp, tone: 'green', spark: trend.map((row) => row.income), to: '/finance/reports' },
    { label: 'Total Expenditure', value: money(currency, month?.expense ?? 0), change: change(month?.expense ?? 0, previous?.expense), upIsGood: false, note: 'vs last month', icon: Wallet, tone: 'red', spark: trend.map((row) => row.expense), to: '/finance/reports' },
    { label: 'Net Profit', value: money(currency, profits[profits.length - 1] ?? 0), change: change(profits[profits.length - 1] ?? 0, profits[profits.length - 2]), note: 'vs last month', icon: Landmark, tone: 'blue', spark: profits, to: '/finance/reports' },
    { label: 'Pending Approvals', value: whole(pending), note: pending ? 'Requires your attention' : 'Nothing waiting on you', icon: ListChecks, tone: 'amber', spark: [], to: '/approvals' },
  ];

  const expenses = detail?.expenseByDepartment ?? [];
  const sliceColours = [blue, green, amber, violet, red];
  const slices = [...expenses.slice(0, 3), ...(expenses.length > 3 ? [{ department: 'Others', amount: expenses.slice(3).reduce((sum, row) => sum + row.amount, 0) }] : [])]
    .map((row, index) => ({ label: row.department, value: row.amount, color: sliceColours[index] }));
  const expenseTotal = slices.reduce((sum, slice) => sum + slice.value, 0);
  const recent = detail?.recent ?? [];

  return (
    <section className="mx-auto grid max-w-[1600px] gap-5">
      <ManagerHeader viewer={viewer} badge="Finance & Accounts Department" badgeIcon={BarChart3} title="Financial Manager Dashboard" />
      <Headlines cards={cards} canOpen={canOpen} />

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={BarChart3} title="Financial Performance" action={<PeriodChip />} className="xl:col-span-8">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} barCategoryGap="22%" barGap={6} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="mgr-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22B04E" /><stop offset="1" stopColor="#14843A" /></linearGradient>
                  <linearGradient id="mgr-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2F86FF" /><stop offset="1" stopColor="#1557D0" /></linearGradient>
                </defs>
                <CartesianGrid stroke="#E8EEF6" vertical={false} />
                <XAxis dataKey="month" tickFormatter={axisMonth} {...axis} />
                <YAxis width={56} tickFormatter={(value) => `${compact(Number(value))}`} {...axis} />
                <Tooltip cursor={{ fill: '#EEF4FD' }} content={<ChartTip format={(value) => money(currency, value)} />} />
                <Legend itemSorter={null as never} verticalAlign="top" iconType="square" iconSize={11} wrapperStyle={{ fontSize: 13, color: '#0B2350', paddingBottom: 12 }} />
                <Bar dataKey="income" name="Revenue" fill={greenBar} radius={[5, 5, 0, 0]} maxBarSize={42}>
                  <LabelList dataKey="income" position="top" formatter={(value: unknown) => (Number(value) ? compact(Number(value)) : '')} style={{ fontSize: 12, fontWeight: 700, fill: '#0B2350' }} />
                </Bar>
                <Bar dataKey="expense" name="Expenses" fill={blueBar} radius={[5, 5, 0, 0]} maxBarSize={42}>
                  <LabelList dataKey="expense" position="top" formatter={(value: unknown) => (Number(value) ? compact(Number(value)) : '')} style={{ fontSize: 12, fontWeight: 700, fill: '#0B2350' }} />
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {trend.every((row) => !row.income && !row.expense) ? <p className="mt-2 text-center text-xs text-slate-500">Bars appear once income and expenses are posted to the ledger.</p> : null}
        </NavyPanel>

        <NavyPanel icon={PieIcon} title="Expense Breakdown" action={<PeriodChip text={String(detail?.year ?? new Date().getFullYear())} />} className="xl:col-span-4">
          {slices.length === 0 ? <Quiet text="No expenses posted this year." /> : <Donut slices={slices} centre={money(currency, expenseTotal, true)} caption="Total" format={(value) => money(currency, value)} />}
        </NavyPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={ClipboardList} title="Recent Transactions" action={<ViewAllLink to="/finance" canOpen={canOpen} />} className="xl:col-span-6">
          {recent.length === 0 ? <Quiet text="No income or expenses posted yet." /> : (
            <Table head={['Date', 'Description', 'Type', 'Amount', 'Status']}>
              {recent.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap px-3 py-2.5 sm:px-4"><span className={row.type === 'income' ? 'text-[#15803D]' : 'text-[#C0262D]'}>{row.type === 'income' ? '↑' : '↓'}</span> {shortDate(row.date)}</td>
                  <td className="max-w-[8rem] truncate px-3 py-2.5 sm:px-4" title={row.description}>{row.description}</td>
                  <td className="px-3 py-2.5 sm:px-4"><Pill status={row.type} /></td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-[#0B2350] sm:px-4">{money(currency, row.amount)}</td>
                  <td className="px-3 py-2.5 sm:px-4"><Pill status="posted" /></td>
                </tr>
              ))}
            </Table>
          )}
        </NavyPanel>

        <NavyPanel icon={CheckCircle2} title="Approvals" count={pending} action={<ViewAllLink to="/approvals" canOpen={canOpen} />} className="xl:col-span-3">
          {inbox.length === 0 ? <Quiet text="No approvals waiting for you." /> : (
            <ul className="-my-2 divide-y divide-line">
              {inbox.slice(0, 3).map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <FileText size={22} className="shrink-0 text-blue-600" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-sm font-semibold text-[#0B2350]" title={item.title}>{item.workflowName} {item.referenceNumber}</div>
                    <div className="truncate text-xs text-slate-500">{item.amount != null ? `${money(item.currencyCode || currency, item.amount)} · ` : ''}{item.title}</div>
                  </div>
                  <Link to={`/approvals/${item.id}`} className="shrink-0 rounded-lg bg-[#1F6FEB] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1557D0]">Review</Link>
                </li>
              ))}
            </ul>
          )}
        </NavyPanel>

        <div className="xl:col-span-3">
          <QuickActions canOpen={canOpen} actions={[
            { label: 'New Transaction', to: '/finance', icon: Calculator, tone: 'green' },
            { label: 'Generate Report', to: '/finance/reports', icon: FileBarChart, tone: 'blue' },
            { label: 'Set Budget', to: '/finance/budgets', icon: CalendarDays, tone: 'violet' },
            { label: 'Payments', to: '/finance/payments', icon: Receipt, tone: 'amber' },
            { label: 'Manage Suppliers', to: '/procurement/suppliers', icon: Users, tone: 'blue' },
            { label: 'Account Settings', to: '/settings', icon: Settings, tone: 'green' },
          ]} />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------ legal ------------------------------------------------ */

const legalTypes: Record<string, string> = { contract: 'Contract', mou: 'MOU', agreement: 'Agreement' };
/** Document workflow states, in the words of the designs. */
const matterStatus: Record<string, { status: string; label: string }> = {
  draft: { status: 'draft', label: 'Draft' },
  in_review: { status: 'review', label: 'Review' },
  awaiting_ceo: { status: 'awaiting_ceo', label: 'With CEO' },
  returned: { status: 'pending', label: 'Returned' },
  approved: { status: 'on_track', label: 'Approved' },
  executed: { status: 'on_track', label: 'On Track' },
};

export function LegalManagerDashboard({ data, viewer, canOpen }: { data: ManagerData; viewer: Viewer; canOpen: (path: string) => boolean }) {
  const detail = data.legalDetail;
  const trend = detail?.trend ?? [];
  const cards: Headline[] = [
    { label: 'Legal Matters (Active)', value: whole(detail?.active ?? 0), note: `+${detail?.newThisMonth ?? 0} this month`, icon: Scale, tone: 'blue', spark: trend.map((row) => row.opened), to: '/legal' },
    { label: 'Under Review', value: whole(data.legal?.pendingReviews ?? 0), note: 'In review or with the CEO', icon: Gavel, tone: 'green', spark: [], to: '/legal' },
    { label: 'Expiring (30 Days)', value: whole(data.legal?.expiring ?? 0), note: 'Contracts and licences', icon: CalendarDays, tone: 'amber', spark: trend.map((row) => row.expiring), to: '/legal' },
    { label: 'Open Risks', value: whole(detail?.openRisks ?? 0), note: detail?.highRisks ? `${detail.highRisks} rated high` : 'None rated high', icon: ShieldAlert, tone: 'violet', spark: [], to: '/legal' },
  ];
  const matters = detail?.matters ?? [];
  const obligations = detail?.obligations ?? [];
  const activity = detail?.activity ?? [];

  return (
    <section className="mx-auto grid max-w-[1600px] gap-5">
      <ManagerHeader viewer={viewer} badge="Legal Affairs Department" badgeIcon={Scale} title="Legal Affairs Manager Dashboard" />
      <Headlines cards={cards} canOpen={canOpen} />

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={Scale} title="Legal Matters" action={<ViewAllLink to="/legal" canOpen={canOpen} />} className="xl:col-span-6">
          {matters.length === 0 ? <Quiet text="No contracts or MOUs recorded yet." /> : (
            <Table head={['#', 'Subject', 'Type', 'Status', 'Due Date']}>
              {matters.map((row, index) => {
                const state = matterStatus[row.status] ?? { status: row.status, label: titleCase(row.status) };
                return (
                  <tr key={row.id}>
                    <td className="px-3 py-2.5 sm:px-4">{index + 1}</td>
                    <td className="max-w-[9rem] truncate px-3 py-2.5 font-medium text-[#0B2350] sm:px-4" title={`${row.title} · ${row.counterparty}`}>{row.title}</td>
                    <td className="px-3 py-2.5 sm:px-4">{legalTypes[row.type] ?? titleCase(row.type)}</td>
                    <td className="px-3 py-2.5 sm:px-4"><Pill status={state.status} label={state.label} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">{shortDate(row.dueOn)}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </NavyPanel>

        <NavyPanel icon={BarChart3} title="Legal Overview" action={<PeriodChip />} className="xl:col-span-6">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} margin={{ top: 22, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
                <defs>
                  <linearGradient id="mgr-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22B04E" /><stop offset="1" stopColor="#14843A" /></linearGradient>
                  <linearGradient id="mgr-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2F86FF" /><stop offset="1" stopColor="#1557D0" /></linearGradient>
                </defs>
                <CartesianGrid stroke="#E8EEF6" vertical={false} />
                <XAxis dataKey="month" tickFormatter={axisMonth} {...axis} />
                <YAxis width={32} allowDecimals={false} {...axis} />
                <Tooltip cursor={{ fill: '#EEF4FD' }} content={<ChartTip format={whole} />} />
                <Legend itemSorter={null as never} verticalAlign="top" iconSize={11} wrapperStyle={{ fontSize: 13, color: '#0B2350', paddingBottom: 12 }} />
                <Bar dataKey="opened" name="New matters" fill={greenBar} radius={[5, 5, 0, 0]} maxBarSize={46}>
                  <LabelList dataKey="opened" position="top" formatter={(value: unknown) => (Number(value) ? String(value) : '')} style={{ fontSize: 12, fontWeight: 700, fill: '#0B2350' }} />
                </Bar>
                <Line type="monotone" dataKey="expiring" name="Expiring" stroke={blue} strokeWidth={2.5} dot={{ r: 4, fill: blue, strokeWidth: 0 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </NavyPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={Zap} title="Recent Activities" action={<ViewAllLink to="/legal" canOpen={canOpen} />} className="xl:col-span-5">
          {activity.length === 0 ? <Quiet text="No legal activity yet." /> : (
            <ul className="-my-2 divide-y divide-line">
              {activity.map((row) => (
                <li key={`${row.kind}-${row.at}-${row.text}`} className="flex items-center gap-3 py-2.5">
                  {row.kind === 'comment' ? <MessageSquareText size={20} className="shrink-0 text-blue-600" /> : <FileText size={20} className="shrink-0 text-[#1E9E46]" />}
                  <span className="min-w-0 flex-1 truncate text-sm text-[#0B2350]" title={row.text}>{row.text}</span>
                  <span className="shrink-0 text-xs text-slate-500">{relative(row.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </NavyPanel>

        <NavyPanel icon={ClipboardList} title="Obligations Due" count={detail?.overdueObligations} className="xl:col-span-4">
          {obligations.length === 0 ? <Quiet text="No open obligations." /> : (
            <ul className="-my-2 divide-y divide-line">
              {obligations.map((row) => (
                <li key={row.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#EEF4FF] text-blue-700"><Bell size={17} /></span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold text-[#0B2350]" title={row.description}>{row.description}</span>
                    <span className="block text-xs text-slate-500">{row.reference} · due {shortDate(row.dueOn)}</span>
                  </span>
                  <Pill status={row.status} />
                </li>
              ))}
            </ul>
          )}
        </NavyPanel>

        <div className="xl:col-span-3">
          <QuickActions canOpen={canOpen} actions={[
            { label: 'Manage Contracts', to: '/legal', icon: Scale, tone: 'green' },
            { label: 'Approvals', to: '/approvals', icon: ListChecks, tone: 'blue' },
            { label: 'Department Registers', to: '/registers', icon: ClipboardList, tone: 'amber' },
            { label: 'Generate Reports', to: '/management', icon: BarChart3, tone: 'violet' },
          ]} />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------ production ------------------------------------------------ */

const cropIcons: LucideIcon[] = [Wheat, Sprout, Leaf, PackageCheck];
const cropTiles = ['bg-[#FFF4D6] text-[#B7791F]', 'bg-[#E3F6E8] text-[#15803D]', 'bg-[#FDEBDD] text-[#C2410C]', 'bg-[#EEF4FF] text-[#1D4ED8]'];

export function ProductionManagerDashboard({ data, viewer, canOpen }: { data: ManagerData; viewer: Viewer; canOpen: (path: string) => boolean }) {
  const detail = data.productionDetail;
  const trend = detail?.trend ?? [];
  const month = trend[trend.length - 1];
  const previous = trend[trend.length - 2];
  const output = month?.outputKg ?? 0;
  const target = month?.targetKg ?? 0;
  const reached = target > 0 ? Math.round((output / target) * 1000) / 10 : null;
  const stock = detail?.stock ?? [];
  // Add up produce held in kilograms or tonnes; other units are counted as items.
  const toKg = (row: { unit: string; onHand: number }) => {
    const unit = row.unit.toLowerCase();
    if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(unit)) return row.onHand;
    if (['t', 'mt', 'tonne', 'tonnes', 'ton', 'tons'].includes(unit)) return row.onHand * 1000;
    return null;
  };
  const weighed = stock.map(toKg).filter((value): value is number => value != null);
  const inStore = stock.filter((row) => !row.out).length;
  const stockValue = weighed.length ? weight(weighed.reduce((sum, value) => sum + value, 0)) : inStore ? `${inStore} item${inStore === 1 ? '' : 's'}` : '—';
  const low = stock.filter((row) => row.low).length;

  const cards: Headline[] = [
    { label: 'Total Production Output', value: weight(output), change: change(output, previous?.outputKg), note: 'vs last month', icon: Leaf, tone: 'green', spark: trend.map((row) => row.outputKg), to: '/farm/harvests' },
    { label: 'Production Target', value: weight(target), note: reached == null ? 'No target set this month' : `${reached}% of target`, icon: Target, tone: 'blue', spark: trend.map((row) => row.targetKg), to: '/farm/targets' },
    { label: 'Haulage Trips', value: whole(detail?.trips.thisMonth ?? 0), change: change(detail?.trips.thisMonth ?? 0, detail?.trips.lastMonth), note: detail?.trips.inTransit ? `${detail.trips.inTransit} in transit` : 'vs last month', icon: Truck, tone: 'amber', spark: [], to: '/haulage' },
    { label: 'Available Stock', value: stockValue, note: stock.length === 0 ? 'No harvested produce in store yet' : low ? `${low} item${low === 1 ? '' : 's'} running low` : 'All produce in stock', icon: Boxes, tone: 'violet', spark: [], to: '/farm/produce' },
  ];

  const farmColours = [green, blue, amber, violet];
  const farms = detail?.farms ?? [];
  const slices = [...farms.slice(0, 3), ...(farms.length > 3 ? [{ farm: 'Other farms', kg: farms.slice(3).reduce((sum, row) => sum + row.kg, 0) }] : [])]
    .filter((row) => row.kg > 0)
    .map((row, index) => ({ label: row.farm, value: row.kg, color: farmColours[index] }));
  const totalKg = slices.reduce((sum, slice) => sum + slice.value, 0);
  const crops = (detail?.crops ?? []).slice(0, 4);
  const chart = trend.map((row) => ({ month: row.month, output: tonnes(row.outputKg), target: tonnes(row.targetKg) }));

  return (
    <section className="mx-auto grid max-w-[1600px] gap-5">
      <ManagerHeader viewer={viewer} badge={`Production & Farm Operations · ${detail?.activeFarms ?? 0} active farm${detail?.activeFarms === 1 ? '' : 's'}`} badgeIcon={Tractor} title="Production Manager Dashboard" />
      <Headlines cards={cards} canOpen={canOpen} />

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={BarChart3} title="Production Trend" action={<PeriodChip />} className="xl:col-span-8">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} barCategoryGap="22%" barGap={6} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="mgr-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22B04E" /><stop offset="1" stopColor="#14843A" /></linearGradient>
                  <linearGradient id="mgr-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2F86FF" /><stop offset="1" stopColor="#1557D0" /></linearGradient>
                </defs>
                <CartesianGrid stroke="#E8EEF6" vertical={false} />
                <XAxis dataKey="month" tickFormatter={axisMonth} {...axis} />
                <YAxis width={48} tickFormatter={(value) => whole(Number(value))} {...axis} />
                <Tooltip cursor={{ fill: '#EEF4FD' }} content={<ChartTip format={(value) => `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} MT`} />} />
                <Legend itemSorter={null as never} verticalAlign="top" iconType="circle" iconSize={11} wrapperStyle={{ fontSize: 13, color: '#0B2350', paddingBottom: 12 }} />
                <Bar dataKey="output" name="Production (MT)" fill={greenBar} radius={[5, 5, 0, 0]} maxBarSize={42}>
                  <LabelList dataKey="output" position="top" formatter={(value: unknown) => (Number(value) ? whole(Number(value)) : '')} style={{ fontSize: 12, fontWeight: 700, fill: '#0B2350' }} />
                </Bar>
                <Bar dataKey="target" name="Target (MT)" fill={blueBar} radius={[5, 5, 0, 0]} maxBarSize={42}>
                  <LabelList dataKey="target" position="top" formatter={(value: unknown) => (Number(value) ? whole(Number(value)) : '')} style={{ fontSize: 12, fontWeight: 700, fill: '#0B2350' }} />
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {chart.every((row) => !row.output && !row.target) ? <p className="mt-2 text-center text-xs text-slate-500">Bars appear once harvests and production targets are recorded.</p> : null}
        </NavyPanel>

        <NavyPanel icon={Leaf} title="Production by Farm" action={<PeriodChip />} className="xl:col-span-4">
          {slices.length === 0 ? <Quiet text="No harvests recorded in the last six months." /> : <Donut slices={slices} centre={weight(totalKg)} caption="Total" format={weight} />}
        </NavyPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <NavyPanel icon={Wheat} title="Harvest & Processing Summary" className="xl:col-span-4">
          {crops.length === 0 ? <Quiet text="No harvests recorded yet." /> : (
            <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
              {crops.map((crop, index) => {
                const Icon = cropIcons[index % cropIcons.length];
                const delta = change(crop.thisMonthKg, crop.lastMonthKg);
                return (
                  <div key={crop.crop} className="flex flex-col items-center rounded-xl border border-line px-2 py-3 text-center">
                    <span className={`grid h-14 w-14 place-items-center rounded-xl ${cropTiles[index % cropTiles.length]}`}><Icon size={28} /></span>
                    <span className="mt-2 text-sm font-semibold text-[#0B2350]">{crop.crop}</span>
                    <span className="whitespace-nowrap font-display text-base font-bold text-[#0B2350] tabular-nums">{weight(crop.thisMonthKg || crop.totalKg)}</span>
                    <span className="text-xs text-slate-500">{crop.thisMonthKg ? 'this month' : 'last 6 months'}</span>
                    {delta != null ? <span className={`mt-1 text-sm font-bold ${delta >= 0 ? 'text-[#15803D]' : 'text-[#C0262D]'}`}>{delta >= 0 ? '▲ +' : '▼ '}{delta}%</span> : null}
                  </div>
                );
              })}
            </div>
          )}
        </NavyPanel>

        <NavyPanel icon={Truck} title="Recent Production Activities" action={<ViewAllLink to="/farm/daily" canOpen={canOpen} />} className="xl:col-span-5">
          {(detail?.recent ?? []).length === 0 ? <Quiet text="No harvests, trips or field work recorded yet." /> : (
            <Table head={['Date', 'Activity', 'Quantity', 'Status']}>
              {(detail?.recent ?? []).map((row, index) => (
                <tr key={`${row.date}-${index}`}>
                  <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">{shortDate(row.date)}</td>
                  <td className="max-w-[9rem] truncate px-3 py-2.5 text-[#0B2350] sm:px-4" title={row.activity}>{row.activity}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums sm:px-4">{row.quantityKg != null ? weight(row.quantityKg) : '—'}</td>
                  <td className="px-3 py-2.5 sm:px-4"><Pill status={row.status} /></td>
                </tr>
              ))}
            </Table>
          )}
        </NavyPanel>

        <div className="xl:col-span-3">
          <QuickActions canOpen={canOpen} actions={[
            { label: 'Record Production', to: '/farm/harvests', icon: Tractor, tone: 'green' },
            { label: 'Plan Production', to: '/farm/targets', icon: ClipboardList, tone: 'blue' },
            { label: 'View Reports', to: '/farm/reports', icon: BarChart3, tone: 'amber' },
            { label: 'Manage Equipment', to: '/farm/equipment', icon: Wrench, tone: 'violet' },
            { label: 'Schedule Haulage', to: '/haulage', icon: Truck, tone: 'blue' },
            { label: 'Update Stock', to: '/inventory', icon: Boxes, tone: 'green' },
          ]} />
        </div>
      </div>
    </section>
  );
}

