import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { LoginResult, PasskeyResponse } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, Segmented, TextInput } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import { useServerConfig } from '../../hooks/queries';
import {
  authenticatePasskey,
  browserSupportsWebAuthn,
  mockAuthenticationResponse,
} from '../../lib/passkeys';
import { copyText } from '../../lib/clipboard';
import { useDrafts } from '../../state/drafts';
import { flash, useUi } from '../../state/ui';

type Mode = 'password' | 'telegram' | 'passkey';

export function Login() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const ui = useUi();
  const cfg = useServerConfig().data;
  const telegram = cfg?.features.telegram !== false;
  const passkeys = cfg?.features.passkeys !== false;
  const bot = cfg?.telegramBot ?? 'halleywalletbot';

  const defaultMode: Mode =
    ui.lastHandle || !ui.lastTelegramUsername ? 'password' : telegram ? 'telegram' : 'password';
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [handle, setHandle] = useState(ui.lastHandle);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [tgStarted, setTgStarted] = useState(false);
  const finishing = useRef(false);
  const supported = browserSupportsWebAuthn();

  const tgLink = useQuery({
    queryKey: ['tg-login-link'],
    queryFn: api.auth.loginTelegramStart,
    enabled: mode === 'telegram' && telegram && tgStarted,
    staleTime: Infinity,
    gcTime: 0,
  });

  const tgStatus = useQuery({
    queryKey: ['tg-login-status', tgLink.data?.linkCode],
    queryFn: () => api.auth.telegramStatus(tgLink.data!.linkCode),
    enabled: mode === 'telegram' && !!tgLink.data?.linkCode && !busy,
    refetchInterval: (q) => (q.state.data?.status === 'ready' || q.state.data?.status === 'expired' ? false : 1500),
  });

  function proceed(res: LoginResult) {
    if (res.twofaRequired) {
      setDrafts({ challenge: { challengeId: res.challengeId, purpose: '2fa', twofaMethod: res.twofaMethod } });
      return navigate('/login/otp');
    }
    sessionStarted();
    navigate('/', { replace: true });
  }

  useEffect(() => {
    const s = tgStatus.data;
    if (mode !== 'telegram' || !s || s.status !== 'ready' || !tgLink.data || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    void (async () => {
      try {
        ui.remember({ lastTelegramUsername: s.telegramUsername });
        const res = await api.auth.loginTelegramComplete({
          linkCode: tgLink.data.linkCode,
          confirmToken: s.confirmToken,
        });
        proceed(res);
      } catch (e) {
        finishing.current = false;
        setErr(errorMessage(e));
        setBusy(false);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- proceed closes over navigate/setDrafts
  }, [tgStatus.data, tgLink.data, mode]);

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

  async function passkeyLogin() {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const options = await api.auth.passkeyLoginOptions(handle.trim() ? { userHandle: handle.trim() } : undefined);
      let response: PasskeyResponse;
      if (supported) {
        response = await authenticatePasskey(options as unknown as Parameters<typeof authenticatePasskey>[0]) as unknown as PasskeyResponse;
      } else if (isMock) {
        response = mockAuthenticationResponse(options);
      } else {
        setErr('Este dispositivo no soporta passkeys');
        setBusy(false);
        return;
      }
      const res = await api.auth.passkeyLoginVerify({ response });
      if (handle.trim()) ui.remember({ lastHandle: handle.trim() });
      proceed(res);
    } catch (e) {
      setErr(errorMessage(e, 'No se pudo usar la passkey'));
      setBusy(false);
    }
  }

  const modeOptions = [
    { id: 'password' as const, label: 'Contraseña' },
    ...(telegram ? [{ id: 'telegram' as const, label: 'Telegram' }] : []),
    ...(passkeys ? [{ id: 'passkey' as const, label: 'Passkey' }] : []),
  ];

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Iniciar sesión" onBack={() => navigate('/welcome')} />
      <div className="push" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <div className="logo-mark" style={{ width: 40, height: 40, borderRadius: 11, fontSize: 20 }}>H</div>
        <h1 className="title title--lg" style={{ margin: '18px 0 0' }}>Hola de nuevo</h1>
      </div>
      {modeOptions.length > 1 && (
        <Segmented
          label="Método de acceso" size="13" value={mode} style={{ marginTop: 18 }}
          onChange={(m) => {
            setMode(m);
            setErr('');
            setBusy(false);
            finishing.current = false;
            if (m !== 'telegram') setTgStarted(false);
          }}
          options={modeOptions}
        />
      )}

      {mode === 'password' && (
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
        </>
      )}

      {mode === 'telegram' && (
        <>
          {!tgStarted ? (
            <>
              <div className="note" style={{ marginTop: 12, padding: 12, fontSize: 13 }}>
                Abrí el bot de Halley, tocá Start y volvé — el acceso se completa solo, sin código.
              </div>
              <ErrorText>{err}</ErrorText>
              <Button
                variant="telegram"
                onClick={() => { setTgStarted(true); setErr(''); finishing.current = false; }}
                disabled={busy}
                style={{ marginTop: 8 }}
              >
                <span>➤</span>Continuar con Telegram
              </Button>
            </>
          ) : (
            <>
              <a
                className="btn btn--telegram btn--md btn--13"
                style={{ marginTop: 12 }}
                href={tgLink.data?.deepLink ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir @{bot} ↗
              </a>
              <button
                type="button" className="code-btn" style={{ marginTop: 8 }} aria-label="Copiar código"
                onClick={async () => tgLink.data && (await copyText(tgLink.data.linkCode)) && flash('Código copiado')}
              >
                {tgLink.data?.linkCode ?? '···-····'}
              </button>
              <div className="note" style={{ marginTop: 12, padding: 12, fontSize: 13 }}>
                {tgStatus.data?.status === 'expired'
                  ? 'El enlace expiró. Empezá de nuevo.'
                  : busy
                    ? 'Confirmado — entrando…'
                    : 'Esperando Start en Telegram…'}
              </div>
              <ErrorText>{err || (tgLink.isError ? 'No pudimos hablar con Halley' : '')}</ErrorText>
              {isMock && <div className="fine" style={{ textAlign: 'center' }}>Demo: el poll confirma solo.</div>}
              {tgStatus.data?.status === 'expired' && (
                <Button
                  style={{ marginTop: 8 }}
                  onClick={() => { setTgStarted(false); finishing.current = false; }}
                >
                  Reintentar
                </Button>
              )}
            </>
          )}
        </>
      )}

      {mode === 'passkey' && (
        <>
          <TextInput
            variant="auth" value={handle} placeholder="Usuario (opcional)" autoComplete="username"
            autoCapitalize="none" spellCheck={false} aria-label="Usuario" style={{ marginTop: 12 }}
            onChange={(e) => { setHandle(e.target.value); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && void passkeyLogin()}
          />
          <div className="note" style={{ marginTop: 8, padding: 12, fontSize: 13 }}>
            Usá Face ID, huella o tu llave de seguridad. El usuario ayuda si tenés varias passkeys.
          </div>
          <ErrorText>{err}</ErrorText>
          <Button onClick={passkeyLogin} disabled={busy} style={{ marginTop: 8 }}>Usar passkey</Button>
        </>
      )}

      <button type="button" className="link-btn" onClick={() => navigate('/recover')}>
        ¿Perdiste el acceso? Usá tu código de recuperación
      </button>
    </Screen>
  );
}
