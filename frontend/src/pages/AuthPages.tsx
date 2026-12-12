import { useState, type ReactNode } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, CheckCircle2, Eye, EyeOff, ShieldCheck, Users } from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { SiteFooter } from '../components/SiteFooter';
import { api, ApiError } from '../lib/api';
import { rememberedWorkspace, useAuth } from '../lib/auth';
import { PRODUCT_NAME } from '../lib/product';
import { Button, controlClass, ErrorText, Field } from '../components/ui';

const fieldClass = 'h-12 w-full rounded-xl border border-line bg-white px-3.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10';

type ResetMethod = 'email' | 'administrator';

/** Brand panel on the left, form on the right. Shared by sign-in and the forgotten-password pages. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white lg:flex-row">
      <aside className="relative hidden overflow-hidden bg-brand-gradient px-12 py-10 text-white lg:flex lg:w-[46%] lg:flex-col">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <Link to="/" className="relative flex items-center gap-3">
          <img src="/brand/logo.svg" alt="" className="h-10 w-10 rounded-xl ring-2 ring-white/30" />
          <span className="font-display text-xl font-semibold">{PRODUCT_NAME}</span>
        </Link>
        <div className="relative my-auto max-w-md">
          <h2 className="font-display text-4xl font-bold leading-tight">Run your whole company from one workspace.</h2>
          <p className="mt-4 text-base leading-relaxed text-white/85">
            People, payroll, approvals, purchasing, stock and the books, with every decision recorded.
          </p>
          <ul className="mt-8 grid gap-4 text-sm">
            {[
              { icon: Users, text: 'HR, leave, attendance and Ghana payroll' },
              { icon: CheckCircle2, text: 'Approval routes with a full decision history' },
              { icon: BarChart3, text: 'Live dashboards for every department' },
              { icon: ShieldCheck, text: 'Each company kept in its own secure database' },
            ].map((item) => (
              <li key={item.text} className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15"><item.icon size={18} /></span>
                {item.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/70">© {new Date().getFullYear()} {PRODUCT_NAME}</p>
      </aside>

      <main className="flex flex-1 flex-col bg-gradient-to-b from-white to-canvas">
        <div className="flex items-center justify-between px-6 pt-6 lg:hidden">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/brand/logo.svg" alt="" className="h-9 w-9 rounded-xl" />
            <span className="font-display text-lg font-semibold text-navy">{PRODUCT_NAME}</span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-6 py-10 sm:px-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <SiteFooter />
      </main>
    </div>
  );
}

function Eyebrow() {
  return <p className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1 text-xs font-semibold text-pine"><span className="h-1.5 w-1.5 rounded-full bg-brand-green" />{PRODUCT_NAME}</p>;
}

function PasswordInput({ registration, autoComplete, autoFocus = false }: { registration: UseFormRegisterReturn; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className={`${fieldClass} pr-11`} type={show ? 'text' : 'password'} autoComplete={autoComplete} autoFocus={autoFocus} {...registration} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-slate-400 hover:text-navy"
        onClick={() => setShow((value) => !value)}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

const passwordRules = [
  { label: 'At least 12 characters', test: (value: string) => value.length >= 12 },
  { label: 'An upper-case letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'A lower-case letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'A digit', test: (value: string) => /[0-9]/.test(value) },
];

function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-2 gap-1 text-xs">
      {passwordRules.map((rule) => {
        const ok = rule.test(value);
        return <li key={rule.label} className={ok ? 'text-green-600' : 'text-slate-500'}>{ok ? '✓' : '○'} {rule.label}</li>;
      })}
    </ul>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-blue-200 bg-cream px-4 py-4 text-sm leading-relaxed text-pine">{children}</div>;
}

export function errorText(reason: unknown, fallback: string) {
  if (!(reason instanceof ApiError)) return fallback;
  return reason.details?.length ? reason.details.map((detail) => detail.message).join(' ') : reason.message;
}

export function LoginPage() {
  const { user, signIn } = useAuth();
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const form = useForm<{ workspace: string; username: string; password: string }>({
    defaultValues: { workspace: params.get('workspace') ?? rememberedWorkspace() },
  });
  if (user) return <Navigate to={user.mustChangePassword ? '/account/password' : '/'} replace />;

  return (
    <AuthShell>
      <form
        onSubmit={form.handleSubmit(async (values) => {
          setError('');
          try {
            await signIn(values.workspace.trim().toLowerCase(), values.username, values.password);
          } catch (reason) {
            setError(reason instanceof ApiError ? reason.message : 'Sign-in failed.');
          }
        })}
      >
        <Eyebrow />
        <h1 className="mt-4 font-display text-3xl font-bold text-navy">Welcome back</h1>
        <p className="mb-8 mt-2 text-sm text-slate-500">Sign in to your company's workspace.</p>
        {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
        <div className="grid gap-5">
          <Field label="Workspace" hint="Your company's workspace code, for example acme-trading.">
            <input className={fieldClass} autoComplete="organization" autoCapitalize="none" spellCheck={false} placeholder="your-company"
              autoFocus={!form.getValues('workspace')} {...form.register('workspace', { required: true })} />
          </Field>
          <Field label="Email or username">
            <input className={fieldClass} autoComplete="username" autoFocus={Boolean(form.getValues('workspace'))} {...form.register('username', { required: true })} />
          </Field>
          <div>
            <Field label="Password">
              <PasswordInput autoComplete="current-password" registration={form.register('password', { required: true })} />
            </Field>
            <div className="mt-2 text-right">
              <Link to="/forgot-password" className="text-sm font-semibold text-pine hover:underline">Forgot password?</Link>
            </div>
          </div>
          <Button variant="cta" className="h-12 w-full text-base" type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="text-center text-sm text-slate-500">
            New company? <Link to="/register" className="font-semibold text-pine hover:underline">Start a free trial</Link>
          </p>
        </div>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [error, setError] = useState('');
  const [sent, setSent] = useState<ResetMethod | null>(null);
  const method = useQuery({
    queryKey: ['password-reset-method'],
    queryFn: () => api<{ data: { method: ResetMethod } }>('/v1/auth/password-reset', {}, false),
    retry: false,
  });
  const byEmail = method.data?.data.method === 'email';
  const form = useForm<{ workspace: string; identifier: string }>({ defaultValues: { workspace: rememberedWorkspace() } });

  return (
    <AuthShell>
      <Eyebrow />
      <h1 className="mt-4 font-display text-3xl font-bold text-navy">Forgot your password?</h1>
      {sent ? (
        <div className="mt-6 grid gap-4">
          <Notice>
            {sent === 'email'
              ? 'If that matches an account, we have emailed a link to reset the password. It expires in 30 minutes. Check your spam folder if it does not arrive.'
              : 'If that matches an account, your request has been sent to the system administrator. They will set a temporary password and give it to you in person or by phone. You will choose your own password when you sign in with it.'}
          </Notice>
          <Link to="/login" className="text-sm font-semibold text-pine hover:underline">Back to sign in</Link>
        </div>
      ) : (
        <form
          onSubmit={form.handleSubmit(async (values) => {
            setError('');
            try {
              const result = await api<{ data: { method: ResetMethod } }>('/v1/auth/forgot-password', { method: 'POST', body: JSON.stringify({ ...values, workspace: values.workspace.trim().toLowerCase() }) }, false);
              setSent(result.data.method);
            } catch (reason) {
              setError(errorText(reason, 'The request could not be sent.'));
            }
          })}
        >
          <p className="mb-8 mt-2 text-sm text-slate-500">
            {byEmail
              ? 'Enter your username or work email and we will email you a link to choose a new password.'
              : 'Enter your username or work email. The system administrator will be asked to reset your password.'}
          </p>
          {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
          <div className="grid gap-5">
            <Field label="Workspace">
              <input className={fieldClass} autoCapitalize="none" spellCheck={false} placeholder="your-company" {...form.register('workspace', { required: true })} />
            </Field>
            <Field label="Username or work email">
              <input className={fieldClass} autoComplete="username" autoFocus {...form.register('identifier', { required: true })} />
            </Field>
            <Button className="h-12 w-full text-base" type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? 'Sending…' : byEmail ? 'Email me a reset link' : 'Ask for a reset'}
            </Button>
            <Link to="/login" className="text-center text-sm font-semibold text-pine hover:underline">Back to sign in</Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const workspace = params.get('workspace') ?? undefined;
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const check = useQuery({
    queryKey: ['reset-token', token],
    enabled: token.length >= 20,
    retry: false,
    queryFn: () => api<{ data: { username: string } }>('/v1/auth/reset-password/check', { method: 'POST', body: JSON.stringify({ token, workspace }) }, false),
  });
  const form = useForm<{ newPassword: string; confirm: string }>();
  const newPassword = form.watch('newPassword') ?? '';
  const invalid = token.length < 20 || check.isError;

  return (
    <AuthShell>
      <Eyebrow />
      <h1 className="mt-4 font-display text-3xl font-bold text-navy">Choose a new password</h1>
      {done ? (
        <div className="mt-6 grid gap-4">
          <Notice>Your password has been changed. Sign in with your new password.</Notice>
          <Link to="/login" className="text-sm font-semibold text-pine hover:underline">Go to sign in</Link>
        </div>
      ) : invalid ? (
        <div className="mt-6 grid gap-4">
          <ErrorText>{errorText(check.error, 'This reset link is not valid. Ask for a new one.')}</ErrorText>
          <Link to="/forgot-password" className="text-sm font-semibold text-pine hover:underline">Ask for a new link</Link>
        </div>
      ) : !check.data ? (
        <p className="mt-6 text-sm text-slate-500">Checking your link…</p>
      ) : (
        <form
          onSubmit={form.handleSubmit(async (values) => {
            setError('');
            if (values.newPassword !== values.confirm) {
              setError('The two passwords are different.');
              return;
            }
            try {
              await api('/v1/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, workspace, newPassword: values.newPassword }) }, false);
              setDone(true);
            } catch (reason) {
              setError(errorText(reason, 'Password was not changed.'));
            }
          })}
        >
          <p className="mb-8 mt-2 text-sm text-slate-500">For the account <span className="font-semibold text-ink">{check.data.data.username}</span>.</p>
          {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
          <div className="grid gap-5">
            <Field label="New password">
              <PasswordInput autoFocus autoComplete="new-password" registration={form.register('newPassword', { required: true, validate: (value) => passwordRules.every((rule) => rule.test(value)) })} />
            </Field>
            <PasswordRules value={newPassword} />
            <Field label="Type it again">
              <PasswordInput autoComplete="new-password" registration={form.register('confirm', { required: true })} />
            </Field>
            <Button className="h-12 w-full text-base" type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? 'Saving…' : 'Save new password'}
            </Button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}

export function PasswordPage() {
  const { user, refreshUser, signOut } = useAuth();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const form = useForm<{ currentPassword: string; newPassword: string }>();
  if (!user) return <Navigate to="/login" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <div className="grid flex-1 place-items-center px-4">
      <form
        className="w-full max-w-md rounded-2xl border border-line bg-white shadow-sm p-6"
        onSubmit={form.handleSubmit(async (values) => {
          setError('');
          try {
            await api('/v1/auth/change-password', { method: 'POST', body: JSON.stringify(values) });
            await refreshUser();
            setDone(true);
          } catch (reason) {
            setError(reason instanceof ApiError ? reason.message : 'Password was not changed.');
          }
        })}
      >
        <h1 className="text-2xl font-semibold">Change password</h1>
        <p className="mt-1 mb-5 text-sm text-slate-600">{user.mustChangePassword ? 'Your temporary password must be replaced before you continue.' : 'Choose a password of at least 12 characters.'}</p>
        {error ? <div className="mb-4"><ErrorText>{error}</ErrorText></div> : null}
        {done ? <p className="text-sm text-pine">Password changed.</p> : null}
        <div className="grid gap-4">
          <Field label="Current password"><input className={controlClass} type="password" {...form.register('currentPassword', { required: true })} /></Field>
          <Field label="New password"><input className={controlClass} type="password" {...form.register('newPassword', { required: true, minLength: 12 })} /></Field>
          <Button type="submit">Update password</Button>
          <button className="text-sm text-slate-500" type="button" onClick={() => signOut()}>Sign out</button>
        </div>
      </form>
      </div>
      <SiteFooter />
    </div>
  );
}
