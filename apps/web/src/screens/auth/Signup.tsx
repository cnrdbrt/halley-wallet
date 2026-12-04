import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthHeader, Button, ErrorText, Screen } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import { useDrafts } from '../../state/drafts';
import { useUi } from '../../state/ui';

/** Account creation is Telegram OAuth only. There is no password and no other channel. */
export function Signup() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const remember = useUi((s) => s.remember);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function authorize() {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const link = await api.auth.signupTelegramStart();
      const { recoveryCode, telegramUsername } = await api.auth.signupTelegramVerify({ linkCode: link.linkCode, code: '123456' });
      remember({ lastTelegramUsername: telegramUsername });
      setDrafts({ issued: { recoveryCode, methodLabel: 'Telegram', restored: false } });
      sessionStarted();
      navigate('/signup/recovery', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Crear cuenta" onBack={() => navigate('/welcome')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Creá tu cuenta</h1>
      <div className="lede">El registro es solo con Telegram. Hali no pide contraseña.</div>
      <div className="note" style={{ marginTop: 18, padding: 14 }}>
        <b>Telegram</b>
        <div style={{ marginTop: 6 }}>Hali quiere acceder a tu nombre de usuario para abrir la billetera.</div>
      </div>
      <ErrorText>{err}</ErrorText>
      {isMock && <div className="fine">Demo: Telegram autoriza la cuenta en este paso.</div>}
      <Button className="push" onClick={authorize} disabled={busy}>Continuar con Telegram</Button>
      <Button variant="ghost" onClick={authorize} disabled={busy} style={{ marginTop: 8 }}>Autorizar</Button>
    </Screen>
  );
}
