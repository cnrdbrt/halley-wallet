import '@fontsource-variable/manrope';
import '@halley/ui/tokens.css';
import './admin.css';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, errorText, get, getToken, setOnUnauthenticated, setToken, type Admin } from './api';
import { Approvals } from './pages/Approvals';
import { Audit } from './pages/Audit';
import { OrchestratorQueue } from './pages/Orchestrator';
import { Custody } from './pages/Custody';
import { Dashboard, type Metrics } from './pages/Dashboard';
import { Pricing } from './pages/Pricing';
import { Rails } from './pages/Rails';
import { Risk } from './pages/Risk';
import { Settings } from './pages/Settings';
import { Transactions } from './pages/Transactions';
import { UserDetail, Users } from './pages/Users';
import { AdminContext } from './ui';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 3000, refetchOnWindowFocus: true } } });

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // The server says whether it wants a code (it always does on mainnet).
  const cfg = useQuery({ queryKey: ['public-config'], queryFn: () => get<{ adminTotp?: boolean }>('/config') });
  const needsCode = cfg.data?.adminTotp !== false;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const out = await api<{ token: string }>('POST', '/admin/auth/login', { email, password, code });
      setToken(out.token);
      onDone();
    } catch (e2) {
      setErr(errorText(e2));
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">H</span>Halley Console</div>
        <div className="sub" style={{ marginTop: 0 }}>Operators only. Every action here is logged.</div>
        <label className="field"><span>Email</span>
          <input className="input input--lg" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field"><span>Password</span>
          <input className="input input--lg" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {needsCode ? (
          <label className="field"><span>Authenticator code</span>
            <input
              className="input input--lg" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required
            />
          </label>
        ) : <div className="banner banner--warn" style={{ margin: 0 }}>Authenticator codes are switched off on this server (testing only).</div>}
        <div className="error" role={err ? 'alert' : undefined}>{err}</div>
        <button className="btn btn--primary btn--lg" disabled={busy}>Sign in</button>
      </form>
    </div>
  );
}

const NAV: { to: string; label: string; count?: (m: Metrics) => number }[] = [
  { to: '/', label: 'Dashboard' },
  { to: '/custody', label: 'Custody' },
  { to: '/users', label: 'Users' },
  { to: '/tx', label: 'Transactions', count: (m) => m.totals.pendingApproval },
  { to: '/approvals', label: 'Approvals', count: (m) => m.totals.pendingApprovals },
  { to: '/pricing', label: 'Pricing' },
  { to: '/rails', label: 'Rails' },
  { to: '/orchestrator', label: 'Orquestador' },
  { to: '/risk', label: 'Risk', count: (m) => m.totals.openFlags },
  { to: '/settings', label: 'Settings' },
  { to: '/audit', label: 'Audit' },
];

function Console({ admin, onLogout }: { admin: Admin; onLogout: () => void }) {
  const [toastText, setToastText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const toast = useCallback((t: string) => {
    setToastText(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastText(''), 2600);
  }, []);
  const { data: metrics } = useQuery({ queryKey: ['metrics'], queryFn: () => get<Metrics>('/admin/metrics'), refetchInterval: 15_000 });

  return (
    <AdminContext.Provider value={{ admin, toast }}>
      <div className="layout">
        <nav className="side" aria-label="Console sections">
          <div className="brand"><span className="brand-mark">H</span>Console</div>
          {NAV.map((n) => {
            const c = metrics && n.count ? n.count(metrics) : 0;
            return (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}>
                {n.label}{c > 0 && <span className="count">{c}</span>}
              </NavLink>
            );
          })}
          <div className="side-foot">
            <span>{admin.email}</span>
            <span>{admin.role}{metrics ? ` · ${metrics.mode}` : ''}</span>
            <button className="btn" onClick={onLogout}>Sign out</button>
          </div>
        </nav>
        <main className="main">
          {metrics && metrics.mode !== 'mock' && (
            <div className="banner banner--mode">
              {metrics.mode === 'mainnet' ? 'MAINNET — every approval here moves real funds.' : 'Testnet — coins have no value.'}
            </div>
          )}
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/custody" element={<Custody />} />
            <Route path="/users" element={<Users />} />
            <Route path="/users/:id" element={<UserDetail />} />
            <Route path="/tx" element={<Transactions />} />
            <Route path="/approvals" element={<Approvals />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/rails" element={<Rails />} />
            <Route path="/orchestrator" element={<OrchestratorQueue />} />
            <Route path="/risk" element={<Risk />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        {toastText && <div className="toast" role="status">{toastText}</div>}
      </div>
    </AdminContext.Provider>
  );
}

function App() {
  const qc = useQueryClient();
  const [hasToken, setHasToken] = useState(!!getToken());
  useEffect(() => {
    // Braces matter: returning the handler would make React call it as the effect's cleanup.
    setOnUnauthenticated(() => setHasToken(false));
  }, []);
  const me = useQuery({ queryKey: ['me', hasToken], queryFn: () => get<Admin>('/admin/auth/me'), enabled: hasToken });

  if (!hasToken) return <Login onDone={() => setHasToken(true)} />;
  if (!me.data) return <div className="login muted">{me.isError ? 'Can’t reach the API.' : 'Loading…'}</div>;
  return (
    <Console
      admin={me.data}
      onLogout={async () => {
        await api('POST', '/admin/auth/logout').catch(() => undefined);
        setToken(null);
        qc.clear();
        setHasToken(false);
      }}
    />
  );
}

const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={routerBasename === '/' ? undefined : routerBasename}>
        <div data-theme="dark" data-accent="orange" style={{ height: '100%', background: 'var(--bg)', color: 'var(--fg)' }}>
          <App />
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
