import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, BadgeCheck, BarChart3, Bell, Boxes, Building2, Check, CheckCircle2, Coins, FileCheck2, Landmark,
  Globe, Loader2, Menu, PlayCircle, Scale, ShieldCheck, ShoppingCart, Sprout, Users, Wallet, Warehouse, Wrench, X,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { rememberWorkspace, useAuth } from '../lib/auth';
import { PRODUCT_NAME } from '../lib/product';
import { Button, ErrorText, Field } from '../components/ui';
import { errorText } from './AuthPages';

export interface Plan {
  code: 'starter' | 'business' | 'enterprise';
  name: string;
  priceMonthly: number | null;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export interface ModuleOption {
  code: string;
  name: string;
  description: string;
}

export interface IndustryTemplate {
  code: string;
  name: string;
  description: string;
  modules: string[];
}

interface PlatformInfo {
  name: string;
  trialDays: number;
  plans: Plan[];
  modules: ModuleOption[];
  templates: IndustryTemplate[];
}

export function usePlatformInfo() {
  return useQuery({
    queryKey: ['platform-info'],
    queryFn: () => api<{ data: PlatformInfo }>('/v1/platform/info', {}, false).then((response) => response.data),
    staleTime: 5 * 60_000,
  });
}

/* ------------------------------------------------------------------ */
/* Layout pieces                                                       */
/* ------------------------------------------------------------------ */

function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <img src="/brand/logo.svg" alt="" className="h-9 w-9 rounded-xl" />
      <span className={`font-display text-lg font-semibold ${light ? 'text-white' : 'text-navy'}`}>{PRODUCT_NAME}</span>
    </Link>
  );
}

function PublicNav() {
  const [open, setOpen] = useState(false);
  const links = [
    { href: '/#features', label: 'Features' },
    { href: '/#modules', label: 'Modules' },
    { href: '/#pricing', label: 'Pricing' },
    { href: '/#faq', label: 'FAQ' },
  ];
  return (
    <div className="fixed inset-x-0 top-3 z-50 px-3 sm:top-4 sm:px-6">
      <nav className="mx-auto flex max-w-6xl items-center justify-between rounded-2xl border border-white/60 bg-white/85 px-4 py-3 shadow-card backdrop-blur-md sm:px-6">
        <Logo />
        <div className="hidden items-center gap-8 md:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="text-sm text-slate-600 transition-colors hover:text-navy">{link.label}</a>
          ))}
        </div>
        <div className="hidden items-center gap-3 md:flex">
          <Link to="/login" className="px-2 text-sm font-medium text-slate-700 transition-colors hover:text-navy">Sign in</Link>
          <Link to="/register" className="inline-flex h-10 items-center rounded-xl bg-brand-green px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-green-dark">
            Start free trial
          </Link>
        </div>
        <button type="button" className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-700 hover:bg-canvas md:hidden" onClick={() => setOpen((value) => !value)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>
      {open ? (
        <div className="mx-auto mt-2 max-w-6xl rounded-2xl border border-line bg-white p-4 shadow-lift md:hidden">
          <div className="grid gap-1">
            {links.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-sm text-slate-700 hover:bg-canvas">{link.label}</a>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link to="/login" className="inline-flex h-11 items-center justify-center rounded-xl border border-line text-sm font-semibold text-navy">Sign in</Link>
            <Link to="/register" className="inline-flex h-11 items-center justify-center rounded-xl bg-brand-green text-sm font-semibold text-white">Free trial</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-500">
            The business system for growing companies: people, payroll, approvals, purchasing, stock and the books in one place.
          </p>
        </div>
        <div>
          <div className="text-sm font-semibold text-navy">Product</div>
          <ul className="mt-3 grid gap-2 text-sm text-slate-500">
            <li><a href="/#features" className="hover:text-navy">Features</a></li>
            <li><a href="/#pricing" className="hover:text-navy">Pricing</a></li>
            <li><Link to="/register" className="hover:text-navy">Start free trial</Link></li>
          </ul>
        </div>
        <div>
          <div className="text-sm font-semibold text-navy">Company</div>
          <ul className="mt-3 grid gap-2 text-sm text-slate-500">
            <li><Link to="/login" className="hover:text-navy">Sign in</Link></li>
            <li><Link to="/privacy" className="hover:text-navy">Privacy policy</Link></li>
            <li><Link to="/terms" className="hover:text-navy">Terms and conditions</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-slate-400">© {new Date().getFullYear()} {PRODUCT_NAME}. All rights reserved.</div>
    </footer>
  );
}

function SectionHeading({ eyebrow, title, highlight, text }: { eyebrow: string; title: string; highlight: string; text: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center rounded-full bg-cream px-3 py-1 text-xs font-semibold text-pine">{eyebrow}</span>
      <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-navy sm:text-4xl">
        {title} <span className="text-gradient">{highlight}</span>
      </h2>
      <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">{text}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard preview illustration                                      */
/* ------------------------------------------------------------------ */

function TrendChart({ height = 180 }: { height?: number }) {
  const revenue = [22, 30, 28, 42, 50, 58, 64, 72];
  const expenses = [18, 20, 24, 26, 30, 34, 36, 40];
  const width = 320;
  const point = (values: number[], index: number) => [
    (index / (values.length - 1)) * width,
    height - (values[index] / 80) * (height - 16) - 8,
  ];
  const path = (values: number[]) => values.map((_, index) => `${index === 0 ? 'M' : 'L'}${point(values, index).join(',')}`).join(' ');
  const area = `${path(revenue)} L${width},${height} L0,${height} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Income rising faster than expenses over eight months">
      <defs>
        <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0080FF" stopOpacity="0.28" />
          <stop offset="1" stopColor="#0080FF" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((line) => <line key={line} x1="0" x2={width} y1={height * line} y2={height * line} stroke="#E4EAF2" />)}
      <path d={area} fill="url(#trend-fill)" />
      <path d={path(revenue)} fill="none" stroke="#0080FF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d={path(expenses)} fill="none" stroke="#8B00FF" strokeWidth="2.5" strokeDasharray="6 5" strokeLinecap="round" />
      {revenue.map((_, index) => index % 2 === 1 ? (
        <circle key={index} cx={point(revenue, index)[0]} cy={point(revenue, index)[1]} r="4.5" fill="#fff" stroke="#0080FF" strokeWidth="2.5" />
      ) : null)}
    </svg>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div className="absolute -inset-6 rounded-[2rem] bg-brand-gradient opacity-15 blur-3xl" aria-hidden="true" />
      <div className="relative rounded-3xl border border-white bg-white/90 p-5 shadow-lift backdrop-blur">
        <div className="rounded-2xl bg-canvas p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-display text-sm font-semibold text-navy">Income and expenses</div>
              <div className="mt-1 flex gap-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand-blue" />Income</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand-violet" />Expenses</span>
              </div>
            </div>
            <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-600">+24.5%</span>
          </div>
          <div className="mt-3"><TrendChart height={150} /></div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-line p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Users size={13} className="text-brand-blue" />Staff</div>
            <div className="mt-1 font-display text-lg font-bold text-navy">148</div>
          </div>
          <div className="rounded-2xl border border-line p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><FileCheck2 size={13} className="text-brand-violet" />Approved</div>
            <div className="mt-1 font-display text-lg font-bold text-navy">92%</div>
          </div>
          <div className="rounded-2xl border border-line p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Boxes size={13} className="text-brand-green" />In stock</div>
            <div className="mt-1 font-display text-lg font-bold text-navy">1,204</div>
          </div>
        </div>
      </div>
      <div className="absolute -right-3 -top-5 hidden items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2 text-sm font-medium text-navy shadow-card sm:flex">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-green-50 text-green-600"><Check size={15} /></span>Payroll posted
      </div>
      <div className="absolute -bottom-6 -left-4 hidden items-center gap-3 rounded-2xl border border-line bg-white px-3 py-2.5 shadow-card sm:flex">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-cream text-pine"><Bell size={16} /></span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-navy">Purchase approved</span>
          <span className="block text-xs text-slate-500">CEO signed off GHS 12,400</span>
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Landing page                                                        */
/* ------------------------------------------------------------------ */

const features = [
  { icon: Users, color: 'text-brand-blue bg-blue-50', title: 'People and HR', text: 'Employee records, leave, attendance, contracts, appraisals and exits, with confidential files kept to HR.' },
  { icon: FileCheck2, color: 'text-brand-violet bg-violet-50', title: 'Approval workflows', text: 'Sequential and parallel routes, spending limits, delegation and reminders, with every decision on record.' },
  { icon: Wallet, color: 'text-green-600 bg-green-50', title: 'Payroll for Ghana', text: 'PAYE and SSNIT calculated for you, salary payments approved, and payslips in every employee’s portal.' },
  { icon: Boxes, color: 'text-brand-blue bg-blue-50', title: 'Purchasing and stock', text: 'Requisitions, purchase orders, goods received and stock movements valued at weighted average cost.' },
  { icon: Landmark, color: 'text-brand-violet bg-violet-50', title: 'Double-entry finance', text: 'Journals, payables, receivables, budgets, petty cash and bank reconciliation on one set of books.' },
  { icon: ShieldCheck, color: 'text-green-600 bg-green-50', title: 'Secure by design', text: 'Each company has its own database schema, role-based access and an audit log that cannot be edited.' },
];

const modules = [
  { icon: Building2, label: 'Organisation' },
  { icon: Users, label: 'Human resources' },
  { icon: Wallet, label: 'Payroll' },
  { icon: FileCheck2, label: 'Approvals' },
  { icon: Boxes, label: 'Procurement' },
  { icon: BarChart3, label: 'Inventory' },
  { icon: Landmark, label: 'Finance' },
  { icon: Coins, label: 'Budgets' },
  { icon: Scale, label: 'Legal' },
  { icon: BadgeCheck, label: 'Operations' },
  { icon: Sprout, label: 'Farm operations' },
  { icon: ShieldCheck, label: 'Audit log' },
];

const faqs = [
  { q: 'How long is the free trial?', a: 'Every new company gets the full product free for the trial period. No card is needed to start.' },
  { q: 'Is our data kept apart from other companies?', a: 'Yes. Each company’s records live in a separate database schema, and every sign-in is tied to its own workspace.' },
  { q: 'Does payroll handle PAYE and SSNIT?', a: 'Yes. Ghana PAYE bands and SSNIT tiers are calculated on each payroll run, and staff see their own payslips.' },
  { q: 'Who sets the company up?', a: 'The person who registers becomes the system administrator. They add departments, positions and the accounts for managers and staff.' },
];

export function LandingPage() {
  const info = usePlatformInfo();
  const trialDays = info.data?.trialDays ?? 14;
  return (
    <div className="min-h-screen bg-white text-ink">
      <PublicNav />

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#EEF4FF] via-white to-white pb-20 pt-32 sm:pt-36">
        <div className="pointer-events-none absolute -right-40 top-20 h-96 w-96 rounded-full bg-brand-violet/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-40 top-40 h-96 w-96 rounded-full bg-brand-blue/10 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-sm font-medium text-pine">
              <span className="h-2 w-2 rounded-full bg-brand-green" />All-in-one business system
            </span>
            <h1 className="mt-6 font-display text-4xl font-bold leading-[1.1] tracking-tight text-navy sm:text-5xl lg:text-6xl">
              Run Your Company From <span className="text-gradient">One Workspace</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600 sm:text-xl">
              HR, payroll, approvals, purchasing, stock and finance for growing companies, with every decision recorded and every department on the same live data.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-green px-6 font-semibold text-white shadow-sm transition-colors hover:bg-brand-green-dark">
                Start free trial <ArrowRight size={18} />
              </Link>
              <a href="#modules" className="inline-flex h-12 items-center gap-2 rounded-xl border-2 border-brand-blue/70 px-6 font-semibold text-pine transition-colors hover:bg-cream">
                <PlayCircle size={18} /> See the modules
              </a>
            </div>
            <dl className="mt-12 flex flex-wrap gap-x-10 gap-y-4">
              <div><dt className="sr-only">Modules</dt><dd className="font-display text-3xl font-bold text-navy">12</dd><div className="text-sm text-slate-500">Modules</div></div>
              <div><dt className="sr-only">Free trial</dt><dd className="font-display text-3xl font-bold text-navy">{trialDays} days</dd><div className="text-sm text-slate-500">Free trial</div></div>
              <div><dt className="sr-only">Setup</dt><dd className="font-display text-3xl font-bold text-navy">2 min</dd><div className="text-sm text-slate-500">To set up</div></div>
            </dl>
          </div>
          <HeroPreview />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-24 bg-canvas py-24">
        <div className="mx-auto max-w-6xl px-6">
          <SectionHeading eyebrow="Features" title="Everything You Need to" highlight="Run the Business"
            text="Built around how companies actually work: requests go up, approvals come down, and the books stay right." />
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <div key={feature.title} className="group rounded-2xl border border-line/70 bg-white p-7 shadow-card transition-shadow duration-200 hover:shadow-lift">
                <span className={`grid h-11 w-11 place-items-center rounded-xl ${feature.color}`}><feature.icon size={21} /></span>
                <h3 className="mt-5 font-display text-lg font-semibold text-navy">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{feature.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dashboard preview */}
      <section id="modules" className="scroll-mt-24 py-24">
        <div className="mx-auto max-w-6xl px-6">
          <SectionHeading eyebrow="Dashboard" title="See Your Company" highlight="at a Glance"
            text="Every department gets a live dashboard, and leadership sees the whole business on one screen." />
          <div className="mt-14 rounded-3xl border border-line bg-white p-4 shadow-lift sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Income this month', value: 'GHS 124,592', change: '+12.5%', up: true },
                { label: 'Active employees', value: '148', change: '+8', up: true },
                { label: 'Pending approvals', value: '7', change: '-3', up: true },
                { label: 'Stock value', value: 'GHS 86,210', change: '-0.4%', up: false },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-sm text-slate-500">{stat.label}</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-display text-xl font-bold text-navy sm:text-2xl">{stat.value}</span>
                    <span className={`text-xs font-semibold ${stat.up ? 'text-green-600' : 'text-red-500'}`}>{stat.change}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="rounded-2xl bg-canvas p-5 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <div className="font-display font-semibold text-navy">Income trend</div>
                  <div className="flex gap-4 text-xs text-slate-500">
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand-blue" />Income</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand-violet" />Expenses</span>
                  </div>
                </div>
                <div className="mt-4"><TrendChart height={200} /></div>
              </div>
              <div className="grid gap-4">
                <div className="rounded-2xl bg-canvas p-5">
                  <div className="font-display font-semibold text-navy">Headcount by department</div>
                  <div className="mt-4 flex items-center gap-5">
                    <svg viewBox="0 0 42 42" className="h-24 w-24 -rotate-90" role="img" aria-label="Operations 45%, Finance 30%, HR 25%">
                      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#0080FF" strokeWidth="6" strokeDasharray="45 55" />
                      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#8B00FF" strokeWidth="6" strokeDasharray="30 70" strokeDashoffset="-45" />
                      <circle cx="21" cy="21" r="15.9" fill="none" stroke="#22C55E" strokeWidth="6" strokeDasharray="25 75" strokeDashoffset="-75" />
                    </svg>
                    <ul className="grid gap-2 text-sm">
                      <li className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-brand-blue" />Operations <b className="text-navy">45%</b></li>
                      <li className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-brand-violet" />Finance <b className="text-navy">30%</b></li>
                      <li className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-brand-green" />HR <b className="text-navy">25%</b></li>
                    </ul>
                  </div>
                </div>
                <div className="rounded-2xl bg-canvas p-5">
                  <div className="font-display font-semibold text-navy">Targets</div>
                  {[
                    { label: 'Budget used', value: 78, color: 'bg-brand-blue' },
                    { label: 'Leave approved on time', value: 92, color: 'bg-brand-green' },
                    { label: 'Stock counted', value: 65, color: 'bg-brand-violet' },
                  ].map((goal) => (
                    <div key={goal.label} className="mt-3">
                      <div className="flex justify-between text-sm text-slate-600"><span>{goal.label}</span><span className="font-semibold text-navy">{goal.value}%</span></div>
                      <div className="mt-1.5 h-2 rounded-full bg-slate-200"><div className={`h-2 rounded-full ${goal.color}`} style={{ width: `${goal.value}%` }} /></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-14 flex flex-wrap justify-center gap-3">
            {modules.map((module) => (
              <span key={module.label} className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm">
                <module.icon size={16} className="text-pine" />{module.label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-24 bg-canvas py-24">
        <div className="mx-auto max-w-6xl px-6">
          <SectionHeading eyebrow="Pricing" title="Simple, Transparent" highlight="Pricing"
            text={`Choose the plan that fits your company. Every plan starts with a ${trialDays}-day free trial.`} />
          <PricingCards plans={info.data?.plans ?? []} loading={info.isLoading} />
          <p className="mt-8 flex items-center justify-center gap-2 text-sm text-slate-500"><ShieldCheck size={16} className="text-green-600" />No card needed to start your trial</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 py-24">
        <div className="mx-auto max-w-3xl px-6">
          <SectionHeading eyebrow="FAQ" title="Questions," highlight="Answered" text="What companies usually ask before they start." />
          <div className="mt-12 grid gap-4">
            {faqs.map((item) => (
              <details key={item.q} className="group rounded-2xl border border-line bg-white p-5 shadow-sm open:shadow-card">
                <summary className="flex cursor-pointer list-none items-center justify-between font-display font-semibold text-navy">
                  {item.q}<span className="ml-4 text-xl text-slate-400 transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Call to action */}
      <section className="px-6 pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-brand-gradient px-8 py-16 text-center text-white shadow-glow">
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
          <h2 className="relative font-display text-3xl font-bold sm:text-4xl">Ready to bring your company into one place?</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-white/85">Create your workspace in a couple of minutes and invite your managers today.</p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-semibold text-pine transition-colors hover:bg-cream">
              Start free trial <ArrowRight size={18} />
            </Link>
            <Link to="/login" className="inline-flex h-12 items-center rounded-xl border-2 border-white/60 px-6 font-semibold text-white transition-colors hover:bg-white/10">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

export function PricingCards({ plans, loading, current, onChoose }: { plans: Plan[]; loading?: boolean; current?: string; onChoose?: (plan: Plan) => void }) {
  if (loading) return <div className="mt-14 grid place-items-center text-slate-400"><Loader2 className="animate-spin" /></div>;
  return (
    <div className="mt-14 grid items-stretch gap-6 lg:grid-cols-3">
      {plans.map((plan) => {
        const highlighted = plan.highlighted;
        const isCurrent = current === plan.code;
        const action = plan.priceMonthly === null ? 'Contact sales' : 'Start free trial';
        const buttonClass = highlighted
          ? 'bg-brand-green text-white hover:bg-brand-green-dark'
          : 'bg-canvas text-navy hover:bg-slate-200';
        return (
          <div key={plan.code} className={`relative flex flex-col rounded-3xl bg-white p-8 shadow-card ${highlighted ? 'border-2 border-brand-blue lg:-my-3 lg:py-11 shadow-lift' : 'border border-line'}`}>
            {highlighted ? (
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-brand-gradient px-4 py-1 text-xs font-semibold text-white shadow-glow">Most popular</span>
            ) : null}
            <h3 className="font-display text-xl font-semibold text-navy">{plan.name}</h3>
            <p className="mt-2 text-sm text-slate-500">{plan.description}</p>
            <div className="mt-6 flex items-baseline gap-1">
              {plan.priceMonthly === null ? (
                <span className="font-display text-4xl font-bold text-navy">Custom</span>
              ) : (
                <>
                  <span className="font-display text-4xl font-bold text-navy">${plan.priceMonthly}</span>
                  <span className="text-sm text-slate-500">/month</span>
                </>
              )}
            </div>
            <ul className="mt-6 grid flex-1 content-start gap-3">
              {plan.features.map((feature) => (
                <li key={feature} className="flex gap-2.5 text-sm text-slate-600"><Check size={18} className="mt-0.5 shrink-0 text-green-500" />{feature}</li>
              ))}
            </ul>
            {onChoose ? (
              <button type="button" disabled={isCurrent} onClick={() => onChoose(plan)}
                className={`mt-8 inline-flex h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-semibold transition-colors disabled:cursor-default disabled:opacity-60 ${buttonClass}`}>
                {isCurrent ? 'Current plan' : plan.priceMonthly === null ? 'Contact sales' : `Choose ${plan.name}`}
              </button>
            ) : (
              <Link to={`/register?plan=${plan.code}`} className={`mt-8 inline-flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition-colors ${buttonClass}`}>
                {action}
              </Link>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Company registration                                                */
/* ------------------------------------------------------------------ */

const countries = [
  { name: 'Ghana', currency: 'GHS', timezone: 'Africa/Accra' },
  { name: 'Nigeria', currency: 'NGN', timezone: 'Africa/Lagos' },
  { name: 'Côte d’Ivoire', currency: 'XOF', timezone: 'Africa/Abidjan' },
  { name: 'Togo', currency: 'XOF', timezone: 'Africa/Lome' },
  { name: 'Burkina Faso', currency: 'XOF', timezone: 'Africa/Ouagadougou' },
  { name: 'Kenya', currency: 'KES', timezone: 'Africa/Nairobi' },
  { name: 'South Africa', currency: 'ZAR', timezone: 'Africa/Johannesburg' },
  { name: 'United Kingdom', currency: 'GBP', timezone: 'Europe/London' },
  { name: 'United States', currency: 'USD', timezone: 'America/New_York' },
  { name: 'Other', currency: 'USD', timezone: 'UTC' },
];

interface RegisterValues {
  companyName: string;
  workspace: string;
  country: string;
  currencyCode: string;
  plan: Plan['code'];
  template: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  password: string;
  acceptTerms: boolean;
}

function slugify(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

const passwordChecks = [
  { label: '12+ characters', test: (value: string) => value.length >= 12 },
  { label: 'Upper-case letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Lower-case letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'A digit', test: (value: string) => /[0-9]/.test(value) },
];

const inputClass = 'h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10';

export function RegisterPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const info = usePlatformInfo();
  const [error, setError] = useState('');
  const [workspaceTouched, setWorkspaceTouched] = useState(false);
  const initialPlan = (['starter', 'business', 'enterprise'] as const).find((code) => code === params.get('plan')) ?? 'business';
  const form = useForm<RegisterValues>({
    defaultValues: { country: 'Ghana', currencyCode: 'GHS', plan: initialPlan, template: params.get('template') ?? 'services', acceptTerms: false, workspace: '', companyName: '' },
  });
  const companyName = form.watch('companyName');
  const workspace = form.watch('workspace');
  const password = form.watch('password') ?? '';
  const country = form.watch('country');

  useEffect(() => {
    if (!workspaceTouched) form.setValue('workspace', slugify(companyName ?? ''));
  }, [companyName, workspaceTouched, form]);

  useEffect(() => {
    const match = countries.find((item) => item.name === country);
    if (match) form.setValue('currencyCode', match.currency);
  }, [country, form]);

  const [debounced, setDebounced] = useState(workspace);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(workspace), 350);
    return () => window.clearTimeout(timer);
  }, [workspace]);
  const availability = useQuery({
    queryKey: ['workspace-available', debounced],
    enabled: debounced.length >= 3,
    queryFn: () => api<{ data: { available: boolean; reason: string | null } }>(`/v1/platform/workspaces/${encodeURIComponent(debounced)}/available`, {}, false).then((response) => response.data),
  });

  const plans = info.data?.plans ?? [];
  const templates = info.data?.templates ?? [];
  const moduleNames = new Map((info.data?.modules ?? []).map((item) => [item.code, item.name]));
  const chosenTemplate = form.watch('template');
  const selectedPlan = useMemo(() => plans.find((plan) => plan.code === form.watch('plan')), [plans, form]);

  if (user) {
    return (
      <AuthFrame>
        <h1 className="font-display text-2xl font-bold text-navy">You are already signed in</h1>
        <p className="mt-2 text-sm text-slate-500">Sign out first to register another company.</p>
        <Link to="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-pine px-5 text-sm font-semibold text-white">Go to your workspace</Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame wide>
      <span className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1 text-xs font-semibold text-pine">
        <span className="h-1.5 w-1.5 rounded-full bg-brand-green" />{info.data?.trialDays ?? 14}-day free trial · no card needed
      </span>
      <h1 className="mt-4 font-display text-3xl font-bold text-navy">Create your company workspace</h1>
      <p className="mt-2 text-sm text-slate-500">You will be the system administrator. You can add your team straight after.</p>

      <form
        className="mt-8 grid gap-6"
        onSubmit={form.handleSubmit(async (values) => {
          setError('');
          const match = countries.find((item) => item.name === values.country);
          try {
            const created = await api<{ data: { workspace: string } }>('/v1/platform/register', {
              method: 'POST',
              body: JSON.stringify({
                ...values,
                workspace: values.workspace.trim().toLowerCase(),
                timezone: match?.timezone ?? 'UTC',
                ownerPhone: values.ownerPhone || null,
              }),
            }, false);
            rememberWorkspace(created.data.workspace);
            await refreshUser();
            navigate('/welcome', { replace: true });
          } catch (reason) {
            setError(errorText(reason, 'The workspace could not be created.'));
          }
        })}
      >
        {error ? <ErrorText>{error}</ErrorText> : null}

        <fieldset className="grid gap-4">
          <legend className="mb-1 font-display text-sm font-semibold text-navy">Your company</legend>
          <Field label="Company name" error={form.formState.errors.companyName ? 'Enter the company name.' : undefined}>
            <input className={inputClass} autoFocus autoComplete="organization" placeholder="Acme Trading Ltd" {...form.register('companyName', { required: true, minLength: 2 })} />
          </Field>
          <Field label="Workspace code"
            hint={availability.data?.available === false ? undefined : 'Your team types this when they sign in. Lowercase letters, numbers and hyphens.'}
            error={availability.data?.available === false && workspace === debounced ? availability.data.reason ?? undefined : form.formState.errors.workspace ? 'Choose a workspace code.' : undefined}>
            <div className="relative">
              <input className={`${inputClass} pr-10`} autoCapitalize="none" spellCheck={false} placeholder="acme-trading"
                {...form.register('workspace', {
                  required: true,
                  pattern: /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/,
                  onChange: () => setWorkspaceTouched(true),
                })} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                {availability.isFetching ? <Loader2 size={16} className="animate-spin text-slate-400" />
                  : availability.data?.available && workspace === debounced ? <CheckCircle2 size={16} className="text-green-500" /> : null}
              </span>
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Country">
              <select className={inputClass} {...form.register('country', { required: true })}>
                {countries.map((item) => <option key={item.name}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Currency">
              <input className={`${inputClass} uppercase`} maxLength={3} {...form.register('currencyCode', { required: true, pattern: /^[A-Za-z]{3}$/ })} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-1 font-display text-sm font-semibold text-navy">What kind of business is it?</legend>
          <p className="-mt-1 text-xs text-slate-500">We set up the departments, positions and modules that fit. You can switch modules on or off at any time.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.map((template) => (
              <label key={template.code} className={`relative flex cursor-pointer flex-col rounded-2xl border border-line bg-white p-4 transition-colors has-[:checked]:border-brand-blue has-[:checked]:bg-cream has-[:checked]:ring-4 has-[:checked]:ring-brand-blue/10 ${template.code === 'complete' ? 'sm:col-span-2' : ''}`}>
                <input type="radio" value={template.code} className="sr-only" {...form.register('template', { required: true })} />
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-navy">{template.name}</span>
                  {chosenTemplate === template.code ? <CheckCircle2 size={16} className="shrink-0 text-brand-blue" /> : null}
                </span>
                <span className="mt-1 text-xs text-slate-500">{template.description}</span>
                <span className="mt-3 flex flex-wrap gap-1.5">
                  {template.modules.map((code) => (
                    <span key={code} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-line">{moduleNames.get(code) ?? code}</span>
                  ))}
                </span>
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">Every company also gets people, leave, attendance, approvals, reports and administration.</p>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-1 font-display text-sm font-semibold text-navy">Plan</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {plans.map((plan) => (
              <label key={plan.code} className="relative flex cursor-pointer flex-col rounded-2xl border border-line bg-white p-4 transition-colors has-[:checked]:border-brand-blue has-[:checked]:bg-cream has-[:checked]:ring-4 has-[:checked]:ring-brand-blue/10">
                <input type="radio" value={plan.code} className="sr-only" {...form.register('plan')} />
                <span className="font-display text-sm font-semibold text-navy">{plan.name}</span>
                <span className="mt-1 text-sm text-slate-500">{plan.priceMonthly === null ? 'Custom' : `$${plan.priceMonthly}/month`}</span>
                {plan.highlighted ? <span className="absolute right-3 top-3 rounded-full bg-brand-gradient px-2 py-0.5 text-[10px] font-semibold text-white">Popular</span> : null}
              </label>
            ))}
          </div>
          {selectedPlan ? <p className="text-xs text-slate-500">{selectedPlan.description} You pay nothing during the trial.</p> : null}
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="mb-1 font-display text-sm font-semibold text-navy">Your administrator account</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name" error={form.formState.errors.ownerName ? 'Enter your name.' : undefined}>
              <input className={inputClass} autoComplete="name" {...form.register('ownerName', { required: true, minLength: 2 })} />
            </Field>
            <Field label="Phone (optional)">
              <input className={inputClass} type="tel" autoComplete="tel" {...form.register('ownerPhone')} />
            </Field>
          </div>
          <Field label="Work email" hint="You sign in with this email." error={form.formState.errors.ownerEmail ? 'Enter a valid email.' : undefined}>
            <input className={inputClass} type="email" autoComplete="email" {...form.register('ownerEmail', { required: true, pattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ })} />
          </Field>
          <Field label="Password">
            <input className={inputClass} type="password" autoComplete="new-password"
              {...form.register('password', { required: true, validate: (value) => passwordChecks.every((check) => check.test(value)) })} />
          </Field>
          <ul className="-mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {passwordChecks.map((check) => (
              <li key={check.label} className={check.test(password) ? 'text-green-600' : 'text-slate-400'}>{check.test(password) ? '✓' : '○'} {check.label}</li>
            ))}
          </ul>
        </fieldset>

        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line accent-[#0A6CDB]" {...form.register('acceptTerms', { required: true })} />
          <span>I agree to the <Link to="/terms" className="font-semibold text-pine hover:underline" target="_blank">terms</Link> and <Link to="/privacy" className="font-semibold text-pine hover:underline" target="_blank">privacy policy</Link>.</span>
        </label>
        {form.formState.errors.acceptTerms ? <p className="-mt-4 text-xs text-red-700">Accept the terms to continue.</p> : null}

        <Button variant="cta" type="submit" className="h-12 text-base" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <><Loader2 size={18} className="animate-spin" /> Setting up your workspace…</> : <>Create workspace <ArrowRight size={18} /></>}
        </Button>
        <p className="text-center text-sm text-slate-500">Already have a workspace? <Link to="/login" className="font-semibold text-pine hover:underline">Sign in</Link></p>
      </form>
    </AuthFrame>
  );
}

/** A centred card on the soft gradient used by registration and the welcome page. */
function AuthFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#EEF4FF] via-white to-canvas">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo />
        <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-navy">Sign in</Link>
      </div>
      <div className={`mx-auto px-4 pb-16 ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="rounded-3xl border border-line/70 bg-white p-6 shadow-lift sm:p-10">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* First steps after registering                                       */
/* ------------------------------------------------------------------ */

export function WelcomePage() {
  const { user } = useAuth();
  const company = user?.company;
  const steps = [
    { to: '/company', title: 'Check your company profile', text: 'Legal name, currency, fiscal year and logo.', icon: Building2 },
    { to: '/organisation/departments', title: 'Review departments and positions', text: 'We added a standard structure you can rename or extend.', icon: BarChart3 },
    { to: '/admin/users', title: 'Create accounts for your managers', text: 'Give HR, finance and operations their own roles.', icon: Users },
    { to: '/employees', title: 'Register employees', text: 'Add people one by one or import a spreadsheet.', icon: BadgeCheck },
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient px-8 py-10 text-white shadow-glow">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <h1 className="relative font-display text-3xl font-bold">Welcome to {company?.name ?? 'your workspace'}</h1>
        <p className="relative mt-2 text-white/85">
          Your workspace code is <b className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono">{company?.workspace}</b>. Share it with your team: they enter it when they sign in.
        </p>
      </div>
      <h2 className="mt-8 font-display text-lg font-semibold text-navy">Get set up in four steps</h2>
      <div className="mt-4 grid gap-3">
        {steps.map((step, index) => (
          <Link key={step.to} to={step.to} className="group flex items-center gap-4 rounded-2xl border border-line/80 bg-white p-5 shadow-card transition-shadow hover:shadow-lift">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-cream text-pine"><step.icon size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-navy">{index + 1}. {step.title}</span>
              <span className="block text-sm text-slate-500">{step.text}</span>
            </span>
            <ArrowRight size={18} className="text-slate-300 transition-colors group-hover:text-pine" />
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Plan and billing (inside the app)                                   */
/* ------------------------------------------------------------------ */

export function BillingPage() {
  const { user } = useAuth();
  const info = usePlatformInfo();
  const company = user?.company;
  const [chosen, setChosen] = useState<Plan | null>(null);
  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-navy sm:text-[28px]">Plan and billing</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {company?.status === 'trial'
            ? `${company.name} is on a free trial of the ${company.plan} plan with ${company.trialDaysLeft ?? 0} day(s) left.`
            : `${company?.name ?? 'Your company'} is on the ${company?.plan ?? ''} plan.`}
        </p>
      </div>
      {chosen ? (
        <div className="mb-6 rounded-2xl border border-blue-200 bg-cream p-5 text-sm text-pine">
          Thanks. Online payment is being set up. To move to the <b>{chosen.name}</b> plan now, email your workspace code
          (<b className="font-mono">{company?.workspace}</b>) and the plan name to our team and we will switch it for you.
        </div>
      ) : null}
      <PricingCards plans={info.data?.plans ?? []} loading={info.isLoading} current={company?.status === 'active' ? company.plan : undefined} onChoose={setChosen} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modules: what the company has switched on                           */
/* ------------------------------------------------------------------ */

interface CompanyModule extends ModuleOption {
  enabled: boolean;
}

const moduleIcons: Record<string, LucideIcon> = {
  payroll: Wallet, finance: Landmark, procurement: ShoppingCart, inventory: Warehouse,
  operations: Wrench, farm: Sprout, legal: Scale, website: Globe,
};

export function ModulesPage() {
  const { refreshUser } = useAuth();
  const current = useQuery({
    queryKey: ['company-modules'],
    queryFn: () => api<{ data: CompanyModule[] }>('/v1/company/modules').then((response) => response.data),
  });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const modules = current.data ?? [];
  const chosen = picked ?? new Set(modules.filter((item) => item.enabled).map((item) => item.code));
  const changed = picked !== null && modules.some((item) => item.enabled !== chosen.has(item.code));

  function toggle(code: string) {
    const next = new Set(chosen);
    if (next.has(code)) next.delete(code); else next.add(code);
    setPicked(next);
    setMessage(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await api('/v1/company/modules', { method: 'PUT', body: JSON.stringify({ modules: [...chosen] }) });
      await current.refetch();
      setPicked(null);
      await refreshUser();
      setMessage({ tone: 'ok', text: 'Saved. The menu now shows the modules you switched on.' });
    } catch (reason) {
      setMessage({ tone: 'error', text: errorText(reason, 'The modules could not be saved.') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-navy sm:text-[28px]">Modules</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Switch on the parts of the system your company uses. A module you switch off leaves the menu and dashboards for everyone,
          and its records are kept, so switching it back on brings them back.
        </p>
      </div>
      {current.isLoading ? <p className="text-sm text-slate-500">Loading modules…</p> : null}
      {current.isError ? <ErrorText>{errorText(current.error, 'The modules could not be loaded.')}</ErrorText> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {modules.map((item) => {
          const Icon = moduleIcons[item.code] ?? Boxes;
          const on = chosen.has(item.code);
          return (
            <button key={item.code} type="button" role="switch" aria-checked={on} onClick={() => toggle(item.code)}
              className={`flex items-start gap-4 rounded-2xl border bg-white p-5 text-left shadow-card transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-blue/20 ${on ? 'border-brand-blue/50' : 'border-line'}`}>
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${on ? 'bg-cream text-pine' : 'bg-canvas text-slate-400'}`}><Icon size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-navy">{item.name}</span>
                <span className="mt-0.5 block text-sm text-slate-500">{item.description}</span>
              </span>
              <span aria-hidden="true" className={`relative mt-1 inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-brand-blue' : 'bg-slate-300'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">Always on: people and employees, organisation, leave, attendance, approvals, reports and administration.</p>
      {message ? (
        <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${message.tone === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>{message.text}</p>
      ) : null}
      <div className="mt-6 flex gap-3">
        <Button type="button" onClick={save} disabled={!changed || saving}>
          {saving ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : 'Save modules'}
        </Button>
        {changed ? <Button type="button" variant="secondary" onClick={() => { setPicked(null); setMessage(null); }}>Undo changes</Button> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Platform operator console                                           */
/* ------------------------------------------------------------------ */

interface TenantRow {
  id: number;
  slug: string;
  companyName: string;
  country: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  plan: string;
  industry: string | null;
  status: string;
  trialDaysLeft: number | null;
  users: number;
  employees: number;
  createdAt: string;
}

export function OperatorPage() {
  const me = useQuery({
    queryKey: ['operator-me'],
    queryFn: () => api<{ data: { name: string; email: string } }>('/v1/platform/operator/me', {}, false).then((response) => response.data),
    retry: false,
  });
  if (me.isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="animate-spin text-slate-400" /></div>;
  return me.data ? <OperatorConsole name={me.data.name} onSignOut={() => me.refetch()} /> : <OperatorSignIn onSignedIn={() => me.refetch()} />;
}

function OperatorSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [error, setError] = useState('');
  const form = useForm<{ email: string; password: string }>();
  return (
    <AuthFrame>
      <h1 className="font-display text-2xl font-bold text-navy">Platform operator sign-in</h1>
      <p className="mt-2 text-sm text-slate-500">For the people who run {PRODUCT_NAME}. Company staff sign in on the normal page.</p>
      <form className="mt-6 grid gap-4" onSubmit={form.handleSubmit(async (values) => {
        setError('');
        try {
          await api('/v1/platform/operator/login', { method: 'POST', body: JSON.stringify(values) }, false);
          onSignedIn();
        } catch (reason) {
          setError(errorText(reason, 'Sign-in failed.'));
        }
      })}>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Field label="Email"><input className={inputClass} type="email" autoComplete="username" {...form.register('email', { required: true })} /></Field>
        <Field label="Password"><input className={inputClass} type="password" autoComplete="current-password" {...form.register('password', { required: true })} /></Field>
        <Button type="submit" className="h-11" disabled={form.formState.isSubmitting}>Sign in</Button>
      </form>
    </AuthFrame>
  );
}

function OperatorConsole({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const tenants = useQuery({
    queryKey: ['operator-tenants'],
    queryFn: () => api<{ data: TenantRow[] }>('/v1/platform/operator/tenants', {}, false).then((response) => response.data),
  });
  const [busy, setBusy] = useState<number | null>(null);
  async function update(id: number, body: Record<string, unknown>) {
    setBusy(id);
    try {
      await api(`/v1/platform/operator/tenants/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, false);
      await tenants.refetch();
    } finally {
      setBusy(null);
    }
  }
  const rows = tenants.data ?? [];
  const counts = {
    total: rows.length,
    trial: rows.filter((row) => row.status === 'trial').length,
    active: rows.filter((row) => row.status === 'active').length,
    suspended: rows.filter((row) => row.status === 'suspended').length,
  };
  const tone: Record<string, string> = {
    trial: 'bg-blue-50 text-blue-700', active: 'bg-green-50 text-green-700', suspended: 'bg-red-50 text-red-700',
  };
  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3"><Logo /><span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700">Operator</span></div>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            {name}
            <Button variant="secondary" small onClick={async () => { await api('/v1/platform/operator/logout', { method: 'POST' }, false); onSignOut(); }}>Sign out</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <h1 className="font-display text-2xl font-bold text-navy">Companies</h1>
        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          {[['All companies', counts.total], ['On trial', counts.trial], ['Paying', counts.active], ['Suspended', counts.suspended]].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-line/80 bg-white px-5 py-4 shadow-card">
              <div className="text-sm text-slate-500">{label}</div>
              <div className="mt-1 font-display text-2xl font-bold text-navy">{value}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 overflow-x-auto rounded-2xl border border-line/80 bg-white shadow-card">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-canvas/70 text-xs text-slate-500">
              <tr>{['Company', 'Owner', 'Plan', 'Status', 'People', 'Registered', ''].map((heading) => <th key={heading} className="border-b border-line px-4 py-3 font-semibold">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3"><div className="font-semibold text-navy">{row.companyName}</div><div className="font-mono text-xs text-slate-500">{row.slug}</div>{row.industry ? <div className="text-xs capitalize text-slate-500">{row.industry}</div> : null}</td>
                  <td className="px-4 py-3"><div>{row.ownerName ?? '—'}</div><div className="text-xs text-slate-500">{row.ownerEmail}</div></td>
                  <td className="px-4 py-3">
                    <select className="h-8 rounded-lg border border-line bg-white px-2 text-sm capitalize" value={row.plan} disabled={busy === row.id}
                      onChange={(event) => update(row.id, { plan: event.target.value })}>
                      {['starter', 'business', 'enterprise'].map((plan) => <option key={plan} value={plan}>{plan}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${tone[row.status] ?? 'bg-slate-100 text-slate-600'}`}>{row.status}</span>
                    {row.status === 'trial' ? <div className="mt-1 text-xs text-slate-500">{row.trialDaysLeft} day(s) left</div> : null}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{row.users} users · {row.employees} staff</td>
                  <td className="px-4 py-3 text-slate-600">{new Date(row.createdAt.replace(' ', 'T')).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {row.status === 'trial' ? <Button small variant="secondary" disabled={busy === row.id} onClick={() => update(row.id, { extendTrialDays: 14 })}>+14 days</Button> : null}
                      {row.status !== 'active' ? <Button small variant="cta" disabled={busy === row.id} onClick={() => update(row.id, { status: 'active' })}>Activate</Button> : null}
                      {row.status !== 'suspended' ? <Button small variant="danger" disabled={busy === row.id} onClick={() => update(row.id, { status: 'suspended' })}>Suspend</Button> : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && !tenants.isLoading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No companies yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
