import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';

export interface SessionUser {
  id: number;
  username: string;
  email: string | null;
  employeeId: number | null;
  employeeName: string | null;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  workspaces: string[];
  /** The company's switched-on optional modules. */
  modules?: string[];
  company: CompanyWorkspace | null;
}

export interface CompanyWorkspace {
  workspace: string;
  name: string;
  plan: string;
  status: 'trial' | 'active' | 'suspended' | 'provisioning' | 'failed';
  trialDaysLeft: number | null;
  platformName: string;
}

const WORKSPACE_KEY = 'platform.workspace';

/** The workspace code this browser last signed in to, to fill the sign-in form. */
export function rememberedWorkspace(): string {
  try { return window.localStorage.getItem(WORKSPACE_KEY) ?? ''; } catch { return ''; }
}

export function rememberWorkspace(slug: string): void {
  try { window.localStorage.setItem(WORKSPACE_KEY, slug); } catch { /* storage may be unavailable */ }
}

interface AuthState {
  user: SessionUser | null;
  ready: boolean;
  signIn: (workspace: string, username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  can: (permission: string) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

declare global {
  interface Window { __bajogoSession?: Promise<{ data: SessionUser } | null> }
}

/**
 * Who is signed in, in one request: the server uses the access cookie or renews the session.
 * public/boot.js usually started this request before the app loaded; it is used only once.
 */
let opening: Promise<SessionUser | null> | null = null;
function openSession(): Promise<SessionUser | null> {
  opening ??= (async () => {
    const early = window.__bajogoSession;
    window.__bajogoSession = undefined;
    const response = early
      ? await early
      : await api<{ data: SessionUser }>('/v1/auth/session', { method: 'POST' }, false).catch(() => null);
    return response?.data ?? null;
  })();
  return opening;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  async function refreshUser(): Promise<void> {
    const response = await api<{ data: SessionUser }>('/v1/auth/me');
    setUser(response.data);
  }

  useEffect(() => {
    openSession()
      .then((sessionUser) => setUser(sessionUser))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthState>(() => ({
    user,
    ready,
    async signIn(workspace: string, username: string, password: string) {
      await api('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ workspace, username, password }),
      });
      rememberWorkspace(workspace);
      await refreshUser();
    },
    async signOut() {
      await api('/v1/auth/logout', { method: 'POST' });
      setUser(null);
    },
    refreshUser,
    can(permission: string) {
      return user?.permissions.includes(permission) ?? false;
    },
  }), [ready, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return context;
}
