import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/*
 * Shared building blocks in the platform design system: white rounded cards on a soft canvas,
 * Poppins headings, blue primary actions and green calls to action. Colours are tokens from
 * tailwind.config.js.
 */

export function Button({
  variant = 'primary',
  small = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'navy' | 'cta'; small?: boolean }) {
  const styles = {
    primary: 'bg-pine text-white shadow-sm hover:bg-[#0858b4]',
    cta: 'bg-brand-green text-white shadow-sm hover:bg-brand-green-dark',
    navy: 'bg-navy text-white hover:bg-slate-700',
    secondary: 'border border-line bg-white text-ink hover:border-slate-300 hover:bg-canvas',
    danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
    ghost: 'text-slate-600 hover:bg-canvas',
  }[variant];
  return (
    <button
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${small ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-sm'} ${styles} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-semibold text-slate-700">{label}</span>
      {children}
      {hint && !error ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
      {error ? <span className="mt-1 block text-xs text-red-700">{error}</span> : null}
    </label>
  );
}

export const controlClass = 'h-10 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10';

export type Tone = 'neutral' | 'good' | 'waiting' | 'bad' | 'info' | 'strong';

const toneClass: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  good: 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/15',
  waiting: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/15',
  bad: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/15',
  info: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/15',
  strong: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/15',
};

const goodStates = new Set([
  'active', 'approved', 'implemented', 'received', 'issued', 'ordered', 'completed', 'paid', 'fulfilled',
  'present', 'open', 'published', 'cleared', 'hired', 'final', 'closed_ok', 'resolved', 'delivered', 'met',
]);
const waitingStates = new Set([
  'pending', 'pending_approval', 'pending_review', 'under_approval', 'submitted', 'draft', 'returned',
  'returned_for_correction', 'returned_to_hr', 'in_review', 'in_progress', 'processing', 'awaiting_ceo',
  'under_accounts_review', 'submitted_to_accounts', 'submitted_for_ceo', 'planned', 'scheduled', 'requested',
  'partial', 'outstanding', 'in_transit', 'waiting', 'shortlisted', 'probation', 'late',
]);
const badStates = new Set([
  'rejected', 'cancelled', 'failed', 'disabled', 'exited', 'inactive', 'absent', 'overdue', 'terminated', 'suspended', 'expired',
]);
const strongStates = new Set(['confidential', 'restricted', 'locked']);

/** The colour a status should carry: green when done, amber while waiting, red when stopped. */
export function statusTone(value?: string | null): Tone {
  if (!value) return 'neutral';
  const key = value.toLowerCase();
  if (strongStates.has(key)) return 'strong';
  if (goodStates.has(key)) return 'good';
  if (badStates.has(key)) return 'bad';
  if (waitingStates.has(key)) return 'waiting';
  return 'neutral';
}

/** A status chip. Pass `value` for a status word, or `tone` and children for anything else. */
export function Badge({ value, tone, children }: { value?: string; tone?: Tone; children?: ReactNode }) {
  const resolved = tone ?? statusTone(value);
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${toneClass[resolved]}`}>
      {children ?? value?.replaceAll('_', ' ')}
    </span>
  );
}

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 backdrop-blur-sm sm:items-center" onMouseDown={onClose}>
      <div
        className={`max-h-[92vh] w-full overflow-auto rounded-3xl bg-white shadow-lift ${wide ? 'max-w-4xl' : 'max-w-xl'}`}
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-navy">{title}</h2>
          <button className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-canvas" onClick={onClose} type="button">Close</button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function Confirm({
  title, message, confirmLabel = 'Confirm', onCancel, onConfirm, busy = false,
}: { title: string; message: ReactNode; confirmLabel?: string; onCancel: () => void; onConfirm: () => void; busy?: boolean }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="text-sm text-slate-600">{message}</div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

/** Page title, a line on what the page is for, and the page's actions or filters on the right. */
export function PageHeader({ title, description, action, children }: { title: ReactNode; description?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  const right = action ?? children;
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm text-slate-500">{description}</p> : null}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2">{right}</div> : null}
    </div>
  );
}

/** A card. Use `title` for a heading inside it and `action` for a button beside that heading. */
export function Panel({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line/80 bg-white p-5 shadow-card ${className}`}>
      {title || action ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? <h2 className="font-display text-[15px] font-semibold text-navy">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** One figure with its label, for the row of numbers at the top of a page. */
export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line/80 bg-white px-5 py-4 shadow-card">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold tabular-nums text-navy">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[] | { value: T; label: ReactNode }[]; value: T; onChange: (value: T) => void }) {
  const list = (tabs as readonly (T | { value: T; label: ReactNode })[]).map((tab) => (typeof tab === 'string' ? { value: tab, label: tab } : tab));
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line" role="tablist">
      {list.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={value === tab.value}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${
            value === tab.value ? 'border-brand-blue text-pine' : 'border-transparent text-slate-500 hover:text-navy'
          }`}
          onClick={() => onChange(tab.value)}
          type="button"
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** A plain data table. Rows are clickable when `onRow` is given. */
export function Table({ columns, rows, onRow, empty = 'Nothing to show yet.' }: { columns: ReactNode[]; rows: ReactNode[][]; onRow?: (index: number) => void; empty?: ReactNode }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-canvas/70 text-xs text-slate-500">
          <tr>{columns.map((column, index) => <th key={index} className="border-b border-line px-3 py-2.5 font-semibold first:rounded-tl-xl last:rounded-tr-xl">{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className={`transition-colors ${onRow ? 'cursor-pointer hover:bg-cream/60' : 'hover:bg-canvas/60'}`} onClick={() => onRow?.(index)}>
              {row.map((cell, cellIndex) => <td key={cellIndex} className="border-b border-line/60 px-3 py-2.5 align-top">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A dropdown you can type into to filter a long list. */
export function SearchSelect({
  value, onChange, options, placeholder = 'Select', required, allowEmpty = true, className = 'w-full', ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  required?: boolean;
  allowEmpty?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [box, setBox] = useState({ top: 0, left: 0, width: 0, upward: false });
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const selected = options.find((option) => option.value === value);
  const needle = query.trim().toLowerCase();
  const filtered = options.filter((option) => option.label.toLowerCase().includes(needle));
  const rows = allowEmpty && !needle ? [{ value: '', label: placeholder }, ...filtered] : filtered;

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useLayoutEffect(() => {
    if (!open || !root.current) return undefined;
    const place = () => {
      const rect = root.current!.getBoundingClientRect();
      const upward = window.innerHeight - rect.bottom < 240 && rect.top > 240;
      setBox({ top: upward ? rect.top : rect.bottom, left: rect.left, width: rect.width, upward });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
  }

  return (
    <div ref={root} className={`relative ${className}`}>
      {required ? <input className="pointer-events-none absolute h-0 w-0 opacity-0" tabIndex={-1} value={value} required onChange={() => undefined} aria-hidden="true" /> : null}
      <input
        className={`${controlClass} pr-8`}
        role="combobox"
        aria-label={ariaLabel ?? placeholder}
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={open ? 'Search' : placeholder}
        value={open ? query : (selected?.label ?? '')}
        onFocus={() => { setOpen(true); setQuery(''); setActive(0); }}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive((index) => Math.min(index + 1, rows.length - 1)); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)); }
          else if (event.key === 'Enter' && open && rows[active]) { event.preventDefault(); choose(rows[active].value); }
          else if (event.key === 'Escape') { setOpen(false); setQuery(''); }
        }}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-olive">▾</span>
      {open ? createPortal(
        <ul
          ref={menu}
          className="fixed z-[80] max-h-56 overflow-auto rounded-xl border border-line bg-white py-1 shadow-lift"
          style={box.upward
            ? { left: box.left, width: box.width, bottom: window.innerHeight - box.top + 4 }
            : { left: box.left, width: box.width, top: box.top + 4 }}
          role="listbox"
        >
          {rows.map((option, index) => (
            <li key={`${option.value}-${option.label}`}>
              <button
                type="button"
                className={`w-full px-3 py-1.5 text-left text-sm hover:bg-canvas ${index === active || option.value === value ? 'bg-cream text-pine' : 'text-ink'}`}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => { event.preventDefault(); choose(option.value); }}
              >
                {option.label}
              </button>
            </li>
          ))}
          {!filtered.length ? <li className="px-3 py-2 text-sm text-slate-500">No matches</li> : null}
        </ul>,
        document.body,
      ) : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 py-12 text-center text-sm text-slate-500">{children}</div>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{children}</div>;
}
