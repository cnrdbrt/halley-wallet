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
    if (!/^\d{6}$/.test(otp)) return setErr('Enter the 6-digit code');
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
      flash('Code sent to Telegram');
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader
        kicker={challenge.purpose === 'tglogin' ? 'Log in with Telegram' : 'Two-factor check'}
        onBack={() => { setDrafts({ challenge: null }); navigate('/login'); }}
      />
      <div className="push">
        <h1 className="title title--lg" style={{ margin: 0 }}>Enter your code</h1>
        <div className="lede">
          {viaTelegram
            ? `We sent a 6-digit code to your Telegram from @${bot}.`
            : 'Open your authenticator app and enter the 6-digit code for Halley.'}
        </div>
      </div>
      <TextInput
        variant="code" value={otp} bad={!!err} placeholder="000 000" inputMode="numeric" maxLength={6}
        autoComplete="one-time-code" aria-label="6-digit code" autoFocus style={{ marginTop: 24 }}
        onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void verify()}
      />
      <ErrorText>{err}</ErrorText>
      <Button onClick={verify} disabled={busy} style={{ marginTop: 8 }}>Verify</Button>
      {viaTelegram && (
        <button type="button" className="link-btn" onClick={resend}>Resend code to Telegram</button>
      )}
      {isMock && viaTelegram && (
        <div className="fine" style={{ marginTop: 12, textAlign: 'center' }}>Demo: there is no bot — any 6 digits work.</div>
      )}
    </Screen>
  );
}
