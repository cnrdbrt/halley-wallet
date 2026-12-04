import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import { useDrafts } from '../../state/drafts';
import { flash, useUi } from '../../state/ui';
import { useServerConfig } from '../../hooks/queries';

export function Otp() {
  const navigate = useNavigate();
  const challenge = useDrafts((s) => s.challenge);
  const setDrafts = useDrafts((s) => s.set);
  const tgUser = useUi((s) => s.lastTelegramUsername);
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!challenge) return <Navigate to="/login" replace />;
  const viaTelegram = challenge.purpose === 'tglogin' || challenge.twofaMethod === 'TELEGRAM';
  const bot = useServerConfig().data?.telegramBot ?? 'halleywalletbot';

  async function verify() {
    if (busy || !challenge) return;
    if (!/^\d{6}$/.test(otp)) return setErr('Ingresá el código de 6 dígitos');
    setBusy(true);
    try {
      if (challenge.purpose === 'tglogin') {
        const res = await api.auth.loginTelegramVerify({ challengeId: challenge.challengeId, code: otp });
        if (res.twofaRequired) {
          setDrafts({ challenge: { challengeId: res.challengeId, purpose: '2fa', twofaMethod: res.twofaMethod } });
          setOtp('');
          setBusy(false);
          return;
        }
      } else {
        await api.auth.twofaVerify({ challengeId: challenge.challengeId, code: otp });
      }
      setDrafts({ challenge: null });
      sessionStarted();
      navigate('/', { replace: true });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  async function resend() {
    try {
      if (challenge?.purpose === 'tglogin') {
        const { challengeId } = await api.auth.loginTelegramSend({ telegramUsername: tgUser });
        setDrafts({ challenge: { ...challenge, challengeId } });
      } else if (challenge) {
        await api.auth.twofaResend({ challengeId: challenge.challengeId });
      }
      flash('Código enviado a Telegram');
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader
        kicker={challenge.purpose === 'tglogin' ? 'Entrar con Telegram' : 'Verificación en dos pasos'}
        onBack={() => { setDrafts({ challenge: null }); navigate('/login'); }}
      />
      <div className="push">
        <h1 className="title title--lg" style={{ margin: 0 }}>Ingresá tu código</h1>
        <div className="lede">
          {viaTelegram
            ? `Te mandamos un código de 6 dígitos a Telegram desde @${bot}.`
            : 'Abrí tu app de autenticación e ingresá el código de 6 dígitos de Halley.'}
        </div>
      </div>
      <TextInput
        variant="code" value={otp} bad={!!err} placeholder="000 000" inputMode="numeric" maxLength={6}
        autoComplete="one-time-code" aria-label="Código de 6 dígitos" autoFocus style={{ marginTop: 24 }}
        onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void verify()}
      />
      <ErrorText>{err}</ErrorText>
      <Button onClick={verify} disabled={busy} style={{ marginTop: 8 }}>Verificar</Button>
      {viaTelegram && (
        <button type="button" className="link-btn" onClick={resend}>Reenviar código a Telegram</button>
      )}
      {isMock && viaTelegram && (
        <div className="fine" style={{ marginTop: 12, textAlign: 'center' }}>Demo: no hay bot — cualquier 6 dígitos sirve.</div>
      )}
    </Screen>
  );
}
