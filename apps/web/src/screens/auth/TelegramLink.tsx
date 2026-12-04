import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import { copyText } from '../../lib/clipboard';
import { useDrafts } from '../../state/drafts';
import { useServerConfig } from '../../hooks/queries';
import { flash, useUi } from '../../state/ui';

export function TelegramLink() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const remember = useUi((s) => s.remember);
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const bot = useServerConfig().data?.telegramBot ?? 'halleywalletbot';
  const link = useQuery({
    queryKey: ['tg-signup-link'], queryFn: api.auth.signupTelegramStart, staleTime: Infinity, gcTime: 0,
  });

  async function finish() {
    if (busy || !link.data) return;
    if (!/^\d{6}$/.test(otp)) return setErr('Enter the 6-digit code from the bot');
    setBusy(true);
    try {
      const { recoveryCode, telegramUsername } = await api.auth.signupTelegramVerify({ linkCode: link.data.linkCode, code: otp });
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
      <AuthHeader kicker="Create account · Telegram" onBack={() => navigate('/signup')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Link your Telegram</h1>
      <div style={{ fontWeight: 700, marginTop: 18 }}>1. Open the bot and send it this code</div>
      <a className="btn btn--telegram btn--md btn--13" style={{ marginTop: 10 }} href={link.data?.deepLink ?? '#'} target="_blank" rel="noopener noreferrer">
        Open @{bot} ↗
      </a>
      <button
        type="button" className="code-btn" style={{ marginTop: 8 }} aria-label="Copy link code"
        onClick={async () => link.data && (await copyText(link.data.linkCode)) && flash('Link code copied')}
      >
        {link.data?.linkCode ?? '···-····'}
      </button>
      <div style={{ fontWeight: 700, marginTop: 16 }}>2. Enter the code the bot replies with</div>
      <TextInput
        variant="code" value={otp} bad={!!err} placeholder="000 000" inputMode="numeric" maxLength={6}
        autoComplete="one-time-code" aria-label="Code from the bot"
        style={{ marginTop: 8, height: 52, fontSize: 22 }}
        onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void finish()}
      />
      <ErrorText>{err || (link.isError ? 'Couldn’t reach Halley — go back and try again' : '')}</ErrorText>
      {isMock && <div className="fine" style={{ textAlign: 'center' }}>Demo: there is no bot — any 6 digits work.</div>}
      <Button className="push" onClick={finish} disabled={busy || !link.data}>Continue</Button>
    </Screen>
  );
}
