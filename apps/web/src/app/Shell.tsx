import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Loading, Toast } from '@halley/ui';
import { api, isMock, resetDemoData } from '../api';
import { useMe, useServerConfig } from '../hooks/queries';
import { useDrafts } from '../state/drafts';
import { flash, useUi } from '../state/ui';
import { endSession } from './session';
import { showIncomingNotice } from '../lib/notify';

const AUTO_LOCK_MS = 5 * 60_000;

/** The 360×600 frame, theme + accent, toast, and session bootstrap. */
export function Shell() {
  const auth = useUi((s) => s.auth);
  const theme = useUi((s) => s.theme);
  const accent = useUi((s) => s.accent);
  const toast = useUi((s) => s.toast);
  const setAuth = useUi((s) => s.setAuth);
  const { data: cfg } = useServerConfig();
  const network = isMock ? ' · demo' : cfg?.mode === 'testnet' ? ' · TESTNET' : '';

  useEffect(() => {
    let alive = true;
    api.auth.restore().then((ok) => alive && setAuth(ok ? 'in' : 'out'), () => alive && setAuth('out'));
    return () => {
      alive = false;
    };
  }, [setAuth]);

  useEffect(() => {
    // Phones and the installed PWA are full-bleed: paint the page behind the frame to match.
    document.documentElement.style.setProperty('--page-bg', theme === 'dark' ? '#141312' : '#f5f4f2');
  }, [theme]);

  return (
    <div className="stage">
      <div className="stage-caption">Halley · custodial wallet{network}</div>
      <div className="frame" data-theme={theme} data-accent={accent}>
        <Toast text={toast} />
        {auth === 'unknown' ? <Loading /> : <Outlet />}
        {auth === 'in' && <Live />}
      </div>
      {!isMock && cfg?.mode === 'testnet' && (
        <div className="stage-note">Testnet: coins here have no value. Never send real funds to a testnet address.</div>
      )}
      {isMock && (
        <div className="stage-note">
          Demo mode: balances, chains and bank rails are simulated in your browser. Never send real funds to a demo
          address or enter a real recovery phrase.{' '}
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('Erase all demo accounts and balances in this browser?')) return;
              resetDemoData();
              window.location.assign(import.meta.env.BASE_URL);
            }}
          >
            Reset demo data
          </button>
        </div>
      )}
    </div>
  );
}

/** Signed-in side effects: prefs → look, realtime invalidation, auto-lock. */
function Live() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const setLook = useUi((s) => s.setLook);

  useEffect(() => {
    if (me) setLook(me.theme, me.accent);
  }, [me, setLook]);

  useEffect(
    () =>
      api.stream.subscribe((e) => {
        if (e.type === 'price.tick') return void qc.invalidateQueries({ queryKey: ['prices'] });
        void qc.invalidateQueries({ queryKey: ['balances'] });
        void qc.invalidateQueries({ queryKey: ['activity'] });
        void qc.invalidateQueries({ queryKey: ['activityItem'] });
        void qc.invalidateQueries({ queryKey: ['accounts'] });
        void qc.invalidateQueries({ queryKey: ['cards'] });
        void qc.invalidateQueries({ queryKey: ['card'] });
        if (e.type === 'activity.created') {
          showIncomingNotice('Halley', 'Incoming transaction — your balance updated.');
        }
      }),
    [qc],
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await endSession();
        navigate('/login', { replace: true });
        flash('Locked after 5 minutes');
      }, AUTO_LOCK_MS);
    };
    const events = ['pointerdown', 'keydown', 'visibilitychange'] as const;
    events.forEach((ev) => window.addEventListener(ev, arm, { passive: true }));
    arm();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, arm));
    };
  }, [navigate]);

  return null;
}

export function RequireAuth() {
  const auth = useUi((s) => s.auth);
  const location = useLocation();
  if (auth === 'out') return <Navigate to={location.pathname === '/' ? '/welcome' : '/login'} replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const auth = useUi((s) => s.auth);
  const issued = useDrafts((s) => s.issued);
  if (auth === 'in') return <Navigate to={issued ? '/signup/recovery' : '/'} replace />;
  return <Outlet />;
}
