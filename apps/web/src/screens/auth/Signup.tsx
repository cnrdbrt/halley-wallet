import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthHeader, Button, ErrorText, Screen } from '@halley/ui';
import { api, errorMessage } from '../../api';
import { sessionStarted } from '../../app/session';
import { useDrafts } from '../../state/drafts';
import { useUi } from '../../state/ui';

/** Account creation is Telegram only. There is no password and no other channel. */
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
    <Screen variant="auth" className="welcome">
      <AuthHeader kicker="Crear cuenta" onBack={() => navigate('/welcome')} />
      <h1 className="welcome-name" style={{ fontSize: 44 }}>Con Telegram.</h1>
      <p className="welcome-line">Hali abre la cuenta con tu usuario de Telegram. No hay contraseña en el alta.</p>
      <ErrorText>{err}</ErrorText>
      <div className="welcome-actions">
        <Button variant="telegram" onClick={authorize} disabled={busy}><span>➤</span>Continuar con Telegram</Button>
      </div>
    </Screen>
  );
}
