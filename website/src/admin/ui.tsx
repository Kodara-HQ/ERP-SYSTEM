import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles = {
    primary: 'bg-forest text-white hover:bg-deep',
    secondary: 'border border-line bg-white text-ink hover:bg-mist',
    danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
  }[variant];
  return (
    <button
      className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export const controlClass = 'mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal outline-none transition-colors placeholder:text-ink/40 focus:border-forest focus:ring-4 focus:ring-forest/10';

export function PageHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-2xl font-semibold text-deep sm:text-3xl">{title}</h1>
      {description ? <p className="mt-1.5 max-w-3xl text-sm text-ink/60">{description}</p> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line bg-white/70 px-4 py-12 text-center text-sm text-ink/60">{children}</div>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{children}</div>;
}
