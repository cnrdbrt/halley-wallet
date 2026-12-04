import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { groupSecret } from '@halley/shared';
import { Button, ErrorText, Header, Loading, MethodButton, Screen, TextInput } from '@halley/ui';
import { api, errorMessage, isMock } from '../api';
import { QrCode } from '../components/QrCode';
import { useSecurity, useServerConfig } from '../hooks/queries';
import { copyText } from '../lib/clipboard';
import { flash } from '../state/ui';

export function TwoFactor() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: security } = useSecurity();
  const cfg = useServerConfig().data;
  const telegram = cfg?.features.telegram !== false;
  const bot = cfg?.telegramBot ?? 'halleywalletbot';
  const [step, setStep] = useState<'choose' | 'app' | 'telegram'>('choose');
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const totp = useQuery({ queryKey: ['totp-setup'], queryFn: api.security.totpSetup, enabled: step === 'app', staleTime: Infinity, gcTime: 0 });
  const link = useQuery({ queryKey: ['tg-2fa-link'], queryFn: api.security.telegramLinkStart, enabled: step === 'telegram', staleTime: Infinity, gcTime: 0 });

  if (!security) return <Loading />;

  async function finish(action: () => Promise<void>, toast: string) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await qc.invalidateQueries({ queryKey: ['security'] });
      flash(toast);
      navigate('/settings');
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  function turnOn() {
    if (!/^\d{6}$/.test(otp)) return setErr('Enter the 6-digit code');
    if (step === 'app') return finish(() => api.security.totpEnable({ code: otp }), 'Two-factor is on');
    if (link.data) return finish(() => api.security.telegramLinkVerify({ linkCode: link.data.linkCode, code: otp }), 'Two-factor is on');
  }

  const codeInput = (
    <>
      <TextInput
        variant="code" value={otp} bad={!!err} placeholder="000 000" inputMode="numeric" maxLength={6} autoComplete="one-time-code"
        aria-label="6-digit code" style={{ marginTop: 8, height: 48, fontSize: 20 }}
        onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void turnOn()}
      />
      <ErrorText>{err}</ErrorText>
    </>
  );

  return (
    <Screen>
      <Header onBack={() => (step === 'choose' || security.twofaMethod ? navigate('/settings') : (setStep('choose'), setOtp(''), setErr('')))} title="Two-factor login" />

      {security.twofaMethod ? (
        <>
          <div style={{ marginTop: 18, padding: 14, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--panel)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--up)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>✓</span>
            <span style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>Enabled</div>
              <div className="list-row-sub">{security.twofaMethod === 'TELEGRAM' ? 'Telegram' : 'Authenticator app'} · asked at every login</div>
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--mute)', lineHeight: 1.5, marginTop: 14 }}>
            Turning this off means only your {security.authMethod === 'TELEGRAM' ? 'Telegram' : 'password'} protects the account.
          </div>
          <ErrorText>{err}</ErrorText>
          <Button variant="danger" size="md" className="push" disabled={busy} onClick={() => finish(api.security.disable2fa, 'Two-factor is off')}>
            Turn off two-factor
          </Button>
        </>
      ) : step === 'choose' ? (
        <>
          <div style={{ color: 'var(--mute)', lineHeight: 1.5, marginTop: 14 }}>Add a second step to log in. Pick how you want to get codes.</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 16 }}>
            <MethodButton icon="123" name="Authenticator app" sub="Google Authenticator, Authy, 1Password. Works offline." onClick={() => setStep('app')} />
            {telegram && <MethodButton telegram icon="➤" name="Telegram" sub="Codes arrive as a message from the Halley bot." onClick={() => setStep('telegram')} />}
          </div>
        </>
      ) : step === 'app' ? (
        <>
          <div style={{ fontWeight: 700, marginTop: 16 }}>1. Scan this in your authenticator app</div>
          <QrCode value={totp.data?.otpauthUrl} label="Authenticator setup QR code" style={{ marginTop: 12 }} />
          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mute)', marginTop: 6 }}>or enter the key manually</div>
          <button
            type="button" aria-label="Copy setup key" data-testid="totp-secret"
            onClick={async () => totp.data && (await copyText(totp.data.secret)) && flash('Key copied')}
            style={{
              marginTop: 6, padding: 10, border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)', color: 'var(--fg)',
              cursor: 'pointer', font: '700 13px var(--font)', letterSpacing: '.12em', wordBreak: 'break-all',
            }}
          >
            {totp.data ? groupSecret(totp.data.secret) : '…'}
          </button>
          <div style={{ fontWeight: 700, marginTop: 16 }}>2. Enter the 6-digit code it shows</div>
          {codeInput}
          <Button className="push" disabled={busy || !totp.data} onClick={turnOn}>Turn on</Button>
        </>
      ) : (
        <>
          <div style={{ fontWeight: 700, marginTop: 16 }}>1. Link your Telegram</div>
          <div style={{ color: 'var(--mute)', lineHeight: 1.5, marginTop: 4, fontSize: 13 }}>
            Open the Halley bot and send it this link code. Only your Telegram account will receive codes.
          </div>
          <a className="btn btn--telegram btn--md btn--13" style={{ marginTop: 12 }} href={link.data?.deepLink ?? '#'} target="_blank" rel="noopener noreferrer">
            Open @{bot} ↗
          </a>
          <button
            type="button" className="code-btn" style={{ marginTop: 8 }} aria-label="Copy link code"
            onClick={async () => link.data && (await copyText(link.data.linkCode)) && flash('Link code copied')}
          >
            {link.data?.linkCode ?? '···-····'}
          </button>
          <div style={{ fontWeight: 700, marginTop: 16 }}>2. Enter the code the bot sends back</div>
          {codeInput}
          {isMock && <div className="fine" style={{ textAlign: 'center' }}>Demo: there is no bot — any 6 digits work.</div>}
          <Button className="push" disabled={busy || !link.data} onClick={turnOn}>Turn on</Button>
        </>
      )}
    </Screen>
  );
}
