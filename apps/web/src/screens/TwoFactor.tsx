import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  const finishing = useRef(false);

  const totp = useQuery({ queryKey: ['totp-setup'], queryFn: api.security.totpSetup, enabled: step === 'app', staleTime: Infinity, gcTime: 0 });
  const link = useQuery({ queryKey: ['tg-2fa-link'], queryFn: api.security.telegramLinkStart, enabled: step === 'telegram', staleTime: Infinity, gcTime: 0 });
  const status = useQuery({
    queryKey: ['tg-2fa-status', link.data?.linkCode],
    queryFn: () => api.auth.telegramStatus(link.data!.linkCode),
    enabled: step === 'telegram' && !!link.data?.linkCode && !busy,
    refetchInterval: (q) => (q.state.data?.status === 'ready' || q.state.data?.status === 'expired' ? false : 1500),
  });

  useEffect(() => {
    const s = status.data;
    if (step !== 'telegram' || !s || s.status !== 'ready' || !link.data || finishing.current) return;
    finishing.current = true;
    void finish(
      () => api.security.telegramLinkComplete({ linkCode: link.data!.linkCode, confirmToken: s.confirmToken }),
      'Autenticación en dos pasos activada',
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.data, link.data, step]);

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
      finishing.current = false;
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  function turnOnTotp() {
    if (!/^\d{6}$/.test(otp)) return setErr('Ingresá el código de 6 dígitos');
    return finish(() => api.security.totpEnable({ code: otp }), 'Autenticación en dos pasos activada');
  }

  const codeInput = (
    <>
      <TextInput
        variant="code" value={otp} bad={!!err} placeholder="000 000" inputMode="numeric" maxLength={6} autoComplete="one-time-code"
        aria-label="Código de 6 dígitos" style={{ marginTop: 8, height: 48, fontSize: 20 }}
        onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void turnOnTotp()}
      />
      <ErrorText>{err}</ErrorText>
    </>
  );

  const signInLabel =
    security.authMethod === 'TELEGRAM' ? 'Telegram' : security.authMethod === 'PASSKEY' ? 'passkey' : 'contraseña';

  return (
    <Screen>
      <Header
        onBack={() => (step === 'choose' || security.twofaMethod ? navigate('/settings') : (setStep('choose'), setOtp(''), setErr(''), finishing.current = false))}
        title="Autenticación en dos pasos"
      />

      {security.twofaMethod ? (
        <>
          <div style={{ marginTop: 18, padding: 14, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--panel)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--up)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>✓</span>
            <span style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>Activada</div>
              <div className="list-row-sub">
                {security.twofaMethod === 'TELEGRAM' ? 'Telegram' : 'App de autenticación (TOTP)'} · se pide en cada inicio
              </div>
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--mute)', lineHeight: 1.5, marginTop: 14 }}>
            Si la apagás, solo tu {signInLabel} protege la cuenta.
          </div>
          <ErrorText>{err}</ErrorText>
          <Button variant="danger" size="md" className="push" disabled={busy} onClick={() => finish(api.security.disable2fa, 'Autenticación en dos pasos desactivada')}>
            Apagar 2FA
          </Button>
        </>
      ) : step === 'choose' ? (
        <>
          <div style={{ color: 'var(--mute)', lineHeight: 1.5, marginTop: 14 }}>
            Sumá un segundo paso al iniciar sesión. Elegí cómo querés recibir los códigos.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 16 }}>
            <MethodButton
              icon="123"
              name="App de autenticación"
              sub="Google Authenticator, Authy, 1Password. Funciona offline (TOTP)."
              onClick={() => setStep('app')}
            />
            {telegram && (
              <MethodButton
                telegram
                icon="➤"
                name="Telegram"
                sub="Abrí el bot, tocá Start y listo — sin tipear códigos."
                onClick={() => { finishing.current = false; setStep('telegram'); }}
              />
            )}
          </div>
        </>
      ) : step === 'app' ? (
        <>
          <div style={{ fontWeight: 700, marginTop: 16 }}>1. Escaneá esto en tu app</div>
          <QrCode value={totp.data?.otpauthUrl} label="Código QR de autenticador" style={{ marginTop: 12 }} />
          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mute)', marginTop: 6 }}>o ingresá la clave a mano</div>
          <button
            type="button" aria-label="Copiar clave" data-testid="totp-secret"
            onClick={async () => totp.data && (await copyText(totp.data.secret)) && flash('Clave copiada')}
            style={{
              marginTop: 6, padding: 10, border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)', color: 'var(--fg)',
              cursor: 'pointer', font: '700 13px var(--font)', letterSpacing: '.12em', wordBreak: 'break-all',
            }}
          >
            {totp.data ? groupSecret(totp.data.secret) : '…'}
          </button>
          <div style={{ fontWeight: 700, marginTop: 16 }}>2. Ingresá el código de 6 dígitos</div>
          {codeInput}
          <Button className="push" disabled={busy || !totp.data} onClick={turnOnTotp}>Activar</Button>
        </>
      ) : (
        <>
          <div style={{ fontWeight: 700, marginTop: 16 }}>Abrí el bot de Halley</div>
          <div style={{ color: 'var(--mute)', lineHeight: 1.5, marginTop: 4, fontSize: 13 }}>
            Tocá Start en Telegram y volvé — el 2FA se activa solo.
          </div>
          <a className="btn btn--telegram btn--md btn--13" style={{ marginTop: 12 }} href={link.data?.deepLink ?? '#'} target="_blank" rel="noopener noreferrer">
            Abrir @{bot} ↗
          </a>
          <button
            type="button" className="code-btn" style={{ marginTop: 8 }} aria-label="Copiar código de enlace"
            onClick={async () => link.data && (await copyText(link.data.linkCode)) && flash('Código copiado')}
          >
            {link.data?.linkCode ?? '···-····'}
          </button>
          <div className="note" style={{ marginTop: 12, padding: 12, fontSize: 13 }}>
            {status.data?.status === 'expired'
              ? 'El enlace expiró. Volvé e intentá de nuevo.'
              : busy
                ? 'Confirmado — activando…'
                : 'Esperando Start en Telegram…'}
          </div>
          <ErrorText>{err}</ErrorText>
          {isMock && <div className="fine" style={{ textAlign: 'center' }}>Demo: el poll confirma solo.</div>}
        </>
      )}
    </Screen>
  );
}
