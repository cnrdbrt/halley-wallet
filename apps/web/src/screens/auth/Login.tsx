import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LoginResult } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, Segmented, TextInput } from '@halley/ui';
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
  const [mode, setMode] = useState<'password' | 'telegram'>(ui.lastHandle || !ui.lastTelegramUsername ? 'password' : 'telegram');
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
    if (!handle.trim()) return setErr('Enter your username');
    if (!pw) return setErr('Enter your password');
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
    if (!name) return setErr('Enter your Telegram username');
    setBusy(true);
    try {
      const { challengeId } = await api.auth.loginTelegramSend({ telegramUsername: name });
      ui.remember({ lastTelegramUsername: name });
      setDrafts({ challenge: { challengeId, purpose: 'tglogin', twofaMethod: null } });
      flash('Code sent to Telegram');
      navigate('/login/otp');
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Log in" onBack={() => navigate('/welcome')} />
      <div className="push" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <div className="logo-mark" style={{ width: 40, height: 40, borderRadius: 11, fontSize: 20 }}>H</div>
        <h1 className="title title--lg" style={{ margin: '18px 0 0' }}>Welcome back</h1>
      </div>
      {telegram && <Segmented
        label="Sign-in method" size="13" value={mode} style={{ marginTop: 18 }}
        onChange={(m) => { setMode(m); setErr(''); }}
        options={[{ id: 'password', label: 'Password' }, { id: 'telegram', label: 'Telegram' }]}
      />}
      {mode === 'password' || !telegram ? (
        <>
          <TextInput
            variant="auth" value={handle} placeholder="Username" autoComplete="username" autoCapitalize="none"
            spellCheck={false} aria-label="Username" style={{ marginTop: 12 }}
            onChange={(e) => { setHandle(e.target.value); setErr(''); }}
          />
          <TextInput
            variant="auth" type="password" value={pw} bad={!!err} placeholder="Password" autoComplete="current-password"
            aria-label="Password" style={{ marginTop: 8 }}
            onChange={(e) => { setPw(e.target.value); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && void logIn()}
          />
          <ErrorText>{err}</ErrorText>
          <Button onClick={logIn} disabled={busy} style={{ marginTop: 8 }}>Log in</Button>
        </>
      ) : (
        <>
          <TextInput
            variant="auth" value={tgUser} bad={!!err} placeholder="@your_telegram" autoCapitalize="none" spellCheck={false}
            aria-label="Telegram username" style={{ marginTop: 12 }}
            onChange={(e) => { setTgUser(e.target.value); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && void sendCode()}
          />
          <div className="note" style={{ marginTop: 8, padding: 12, fontSize: 13 }}>
            We'll message a 6-digit login code to the Telegram account linked to this wallet.
          </div>
          <ErrorText>{err}</ErrorText>
          <Button variant="telegram" onClick={sendCode} disabled={busy} style={{ marginTop: 8 }}>
            <span>➤</span>Send me a login code
          </Button>
        </>
      )}
      <button type="button" className="link-btn" onClick={() => navigate('/recover')}>
        Lost access? Use your recovery code
      </button>
    </Screen>
  );
}
