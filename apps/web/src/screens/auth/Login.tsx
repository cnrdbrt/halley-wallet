import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LoginResult } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { api, errorMessage } from '../../api';
import { sessionStarted } from '../../app/session';
import { useServerConfig } from '../../hooks/queries';
import { useDrafts } from '../../state/drafts';
import { flash, useUi } from '../../state/ui';

export function Login() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const ui = useUi();
  const telegram = useServerConfig().data?.features.telegram !== false;
  const [mode, setMode] = useState<'password' | 'telegram'>('telegram');
  const [handle, setHandle] = useState(ui.lastHandle);
  const [tgUser, setTgUser] = useState(ui.lastTelegramUsername);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function proceed(res: LoginResult) {
    if (res.twofaRequired) {
      setDrafts({ challenge: { challengeId: res.challengeId, purpose: '2fa', twofaMethod: res.twofaMethod } });
      return navigate('/login/otp');
    }
    sessionStarted();
    navigate('/', { replace: true });
  }

  async function logIn() {
    if (busy) return;
    if (!handle.trim()) return setErr('Ingresá tu usuario');
    if (!pw) return setErr('Ingresá tu contraseña');
    setBusy(true);
    try {
      const res = await api.auth.loginPassword({ userHandle: handle.trim(), password: pw });
      ui.remember({ lastHandle: handle.trim() });
      proceed(res);
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  async function sendCode() {
    if (busy) return;
    const name = tgUser.trim().replace(/^@/, '');
    if (!name) return setErr('Ingresá tu usuario de Telegram');
    setBusy(true);
    try {
      const { challengeId } = await api.auth.loginTelegramSend({ telegramUsername: name });
      ui.remember({ lastTelegramUsername: name });
      setDrafts({ challenge: { challengeId, purpose: 'tglogin', twofaMethod: null } });
      flash('Código enviado a Telegram');
      navigate('/login/otp');
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Iniciar sesión" onBack={() => navigate('/welcome')} />
      <h1 className="welcome-name" style={{ fontSize: 44, marginTop: 28 }}>Hola de nuevo.</h1>
      <p className="welcome-line">Entrá con el Telegram de tu cuenta.</p>
      {mode === 'password' || !telegram ? (
        <>
          <TextInput
            variant="auth" value={handle} placeholder="Usuario" autoComplete="username" autoCapitalize="none"
            spellCheck={false} aria-label="Usuario" style={{ marginTop: 12 }}
            onChange={(e) => { setHandle(e.target.value); setErr(''); }}
          />
          <TextInput
            variant="auth" type="password" value={pw} bad={!!err} placeholder="Contraseña" autoComplete="current-password"
            aria-label="Contraseña" style={{ marginTop: 8 }}
            onChange={(e) => { setPw(e.target.value); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && void logIn()}
          />
          <ErrorText>{err}</ErrorText>
          <Button onClick={logIn} disabled={busy} style={{ marginTop: 8 }}>Continuar</Button>
          {telegram && (
            <button type="button" className="auth-quiet" onClick={() => { setMode('telegram'); setErr(''); }}>
              Volver a Telegram
            </button>
          )}
        </>
      ) : (
        <>
          <TextInput
            variant="auth" value={tgUser} bad={!!err} placeholder="@tu_telegram" autoCapitalize="none" spellCheck={false}
            aria-label="Usuario de Telegram" style={{ marginTop: 12 }}
            onChange={(e) => { setTgUser(e.target.value); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && void sendCode()}
          />
          <div className="note" style={{ marginTop: 8, padding: 12, fontSize: 13 }}>
            Te mandamos un código de 6 dígitos al Telegram vinculado a esta billetera.
          </div>
          <ErrorText>{err}</ErrorText>
          <Button variant="telegram" onClick={sendCode} disabled={busy} style={{ marginTop: 8 }}>
            <span>➤</span>Enviame el código
          </Button>
          <button type="button" className="auth-quiet" onClick={() => { setMode('password'); setErr(''); }}>
            Entrar con usuario y contraseña
          </button>
        </>
      )}
      <button type="button" className="link-btn" onClick={() => navigate('/recover')}>
        ¿Perdiste el acceso? Usá tu código de recuperación
      </button>
    </Screen>
  );
}
