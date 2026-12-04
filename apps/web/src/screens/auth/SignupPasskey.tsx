import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PasskeyResponse } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import {
  browserSupportsWebAuthn,
  mockRegistrationResponse,
  registerPasskey,
} from '../../lib/passkeys';
import { useDrafts } from '../../state/drafts';
import { useUi } from '../../state/ui';

export function SignupPasskey() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const remember = useUi((s) => s.remember);
  const [handle, setHandle] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const supported = browserSupportsWebAuthn();

  async function create() {
    if (busy) return;
    const userHandle = handle.trim();
    if (!userHandle) return setErr('Elegí un usuario');
    setBusy(true);
    setErr('');
    try {
      const options = await api.auth.passkeyRegisterOptions({ userHandle });
      let response: PasskeyResponse;
      if (supported) {
        response = await registerPasskey(options as unknown as Parameters<typeof registerPasskey>[0]) as unknown as PasskeyResponse;
      } else if (isMock) {
        response = mockRegistrationResponse(options, userHandle);
      } else {
        setErr('Este dispositivo no soporta passkeys');
        setBusy(false);
        return;
      }
      const { recoveryCode } = await api.auth.passkeyRegisterVerify({
        userHandle,
        response,
        deviceLabel: navigator.userAgent.includes('Mac') ? 'Este Mac' : 'Este dispositivo',
      });
      remember({ lastHandle: userHandle });
      setDrafts({ issued: { recoveryCode, methodLabel: 'Passkey', restored: false } });
      sessionStarted();
      navigate('/signup/recovery', { replace: true });
    } catch (e) {
      setErr(errorMessage(e, 'No se pudo crear la passkey'));
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Crear cuenta · Passkey" onBack={() => navigate('/signup')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Passkey</h1>
      <div className="lede">
        Entrá con Face ID, huella o la llave de seguridad del dispositivo. Sin contraseña.
      </div>
      <TextInput
        variant="auth" value={handle} bad={!!err} placeholder="Usuario" autoComplete="username"
        autoCapitalize="none" spellCheck={false} aria-label="Usuario" style={{ marginTop: 18 }}
        onChange={(e) => { setHandle(e.target.value); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void create()}
      />
      <ErrorText>{err}</ErrorText>
      {!supported && !isMock && (
        <div className="note" style={{ marginTop: 8, padding: 12, fontSize: 13 }}>
          Tu navegador no ofrece WebAuthn. Probá Chrome, Safari o Edge en un dispositivo con biometría.
        </div>
      )}
      {isMock && !supported && (
        <div className="fine" style={{ textAlign: 'center' }}>Demo: passkey simulada (sin WebAuthn en este entorno).</div>
      )}
      <Button className="push" onClick={create} disabled={busy}>Crear passkey</Button>
    </Screen>
  );
}
