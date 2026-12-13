import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, ApiError } from './api';
import { Button, controlClass, ErrorText, PageHeader } from './ui';
import { WebsiteAdminPage, WebsiteApplicationsPage, WebsiteEnquiriesPage } from './WebsiteAdmin';

interface Admin {
  id: number;
  email: string;
  name: string;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

/** The website's own admin, at /admin. It has its own sign-in and shares nothing with the ERP. */
export function AdminApp() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    document.title = 'Website admin · BAJOGO ENTERPRISE';
    api<{ data: Admin }>('/v1/admin/auth/me')
      .then((payload) => setAdmin(payload.data))
      .catch(() => setAdmin(null))
      .finally(() => setChecked(true));
    const signedOut = () => setAdmin(null);
    window.addEventListener('site-admin-signed-out', signedOut);
    return () => window.removeEventListener('site-admin-signed-out', signedOut);
  }, []);

  if (!checked) return <p className="grid min-h-screen place-items-center text-sm text-ink/60">Loading…</p>;
  if (!admin) return <SignIn onSignedIn={setAdmin} />;
  return (
    <QueryClientProvider client={queryClient}>
      <Layout admin={admin} onSignOut={async () => {
        await api('/v1/admin/auth/logout', { method: 'POST' }).catch(() => undefined);
        queryClient.clear();
        setAdmin(null);
      }}>
        <Routes>
          <Route index element={<WebsiteAdminPage />} />
          <Route path="enquiries" element={<WebsiteEnquiriesPage />} />
          <Route path="applications" element={<WebsiteApplicationsPage />} />
          <Route path="account" element={<AccountPage admin={admin} />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </Layout>
    </QueryClientProvider>
  );
}

function Layout({ admin, onSignOut, children }: { admin: Admin; onSignOut: () => void; children: ReactNode }) {
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${isActive ? 'bg-gold text-deep' : 'text-white/80 hover:bg-white/10 hover:text-white'}`;
  return (
    <div className="min-h-screen bg-mist">
      <header className="bg-deep text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <a href="/" className="mr-2 flex items-center gap-2">
            <img src="/brand/bajogo-mark.png" alt="" className="h-9 w-9 rounded-full bg-white object-contain" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
            <span className="font-display text-lg font-semibold">Website admin</span>
          </a>
          <nav className="flex flex-wrap gap-1">
            <NavLink to="/admin" end className={link}>Content</NavLink>
            <NavLink to="/admin/enquiries" className={link}>Enquiries</NavLink>
            <NavLink to="/admin/applications" className={link}>Applications</NavLink>
            <NavLink to="/admin/account" className={link}>Account</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-white/70 sm:inline">{admin.name}</span>
            <button type="button" onClick={onSignOut} className="rounded-full border border-white/30 px-3 py-1.5 font-semibold hover:bg-white/10">Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: (admin: Admin) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const payload = await api<{ data: Admin }>('/v1/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      onSignedIn(payload.data);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-h-screen place-items-center bg-deep px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-card">
        <h1 className="font-display text-2xl font-semibold text-deep">Website admin</h1>
        <p className="mt-1 text-sm text-ink/60">Sign in to edit the BAJOGO ENTERPRISE website.</p>
        <div className="mt-6 grid gap-4">
          {error ? <ErrorText>{error}</ErrorText> : null}
          <label className="text-sm font-semibold">Email
            <input name="email" type="email" autoComplete="username" required autoFocus className={controlClass} />
          </label>
          <label className="text-sm font-semibold">Password
            <input name="password" type="password" autoComplete="current-password" required className={controlClass} />
          </label>
          <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        </div>
        <a href="/" className="mt-6 block text-center text-sm text-forest hover:underline">Back to the website</a>
      </form>
    </div>
  );
}

function AccountPage({ admin }: { admin: Admin }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (form.get('newPassword') !== form.get('confirm')) {
      setMessage({ ok: false, text: 'The new passwords do not match.' });
      return;
    }
    try {
      await api('/v1/admin/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }) });
      formElement.reset();
      setMessage({ ok: true, text: 'Password changed. Other signed-in browsers are signed out.' });
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof ApiError ? reason.message : 'The password could not be changed.' });
    }
  }
  return (
    <section>
      <PageHeader title="Account" description={`Signed in as ${admin.email}.`} />
      <form onSubmit={submit} className="grid max-w-md gap-3 rounded-2xl border border-line bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-deep">Change password</h2>
        <label className="text-sm font-semibold">Current password
          <input name="currentPassword" type="password" autoComplete="current-password" required className={controlClass} />
        </label>
        <label className="text-sm font-semibold">New password
          <input name="newPassword" type="password" autoComplete="new-password" required minLength={12} className={controlClass} />
        </label>
        <label className="text-sm font-semibold">Repeat new password
          <input name="confirm" type="password" autoComplete="new-password" required minLength={12} className={controlClass} />
        </label>
        <p className="text-xs text-ink/60">At least 12 characters with an upper-case letter, a lower-case letter and a digit.</p>
        <Button type="submit">Change password</Button>
        {message ? <p className={`rounded-xl px-3 py-2 text-sm ${message.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{message.text}</p> : null}
      </form>
    </section>
  );
}
