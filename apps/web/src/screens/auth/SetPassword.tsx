import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { passwordSchema, userHandleSchema } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { ApiError, api, errorMessage } from '../../api';
import { sessionStarted } from '../../app/session';
import { useDrafts } from '../../state/drafts';
import { flash, useUi } from '../../state/ui';

const COPY = {
  signup: { kicker: 'Crear cuenta · 2 de 2', title: 'Elegí una contraseña', back: '/signup' },
  recover: { kicker: 'Recuperar acceso · nueva contraseña', title: 'Nueva contraseña', back: '/recover' },
  change: { kicker: 'Seguridad · nueva contraseña', title: 'Nueva contraseña', back: '/settings' },
} as const;

/** One screen, three jobs: sign-up, post-recovery reset, and change-password from Settings. */
export function SetPassword({ mode }: { mode: keyof typeof COPY }) {
  const navigate = useNavigate();
  const resetToken = useDrafts((s) => s.resetToken);
  const setDrafts = useDrafts((s) => s.set);
  const remember = useUi((s) => s.remember);
  const [handle, setHandle] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<{ field: 'handle' | 'pw'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = COPY[mode];

  if (mode === 'recover' && !resetToken) return <Navigate to="/recover" replace />;

  async function submit() {
    if (busy) return;
    if (mode === 'signup') {
      const h = userHandleSchema.safeParse(handle);
      if (!h.success) return setErr({ field: 'handle', text: h.error.issues[0].message });
    }
    const p = passwordSchema.safeParse(pw);
    if (!p.success) return setErr({ field: 'pw', text: p.error.issues[0].message });
    if (pw !== pw2) return setErr({ field: 'pw', text: 'Las contraseñas no coinciden' });

    setBusy(true);
    try {
      if (mode === 'signup') {
        const { recoveryCode } = await api.auth.signupPassword({ userHandle: handle.trim(), password: pw });
        remember({ lastHandle: handle.trim() });
        setDrafts({ issued: { recoveryCode, methodLabel: 'password', restored: false } });
        sessionStarted();
        navigate('/signup/recovery', { replace: true });
      } else if (mode === 'recover') {
        const { recoveryCode, userHandle } = await api.auth.recoverPassword({ resetToken: resetToken!, password: pw });
        remember({ lastHandle: userHandle });
        setDrafts({ issued: { recoveryCode, methodLabel: 'password', restored: true }, resetToken: null });
        sessionStarted();
        navigate('/signup/recovery', { replace: true });
      } else {
        await api.security.changePassword({ password: pw });
        flash('Contraseña actualizada');
        navigate('/settings', { replace: true });
      }
    } catch (e) {
      const field = e instanceof ApiError && e.field === 'userHandle' ? 'handle' : 'pw';
      setErr({ field, text: errorMessage(e) });
      setBusy(false);
    }
  }

  const onEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && void submit();

  return (
    <Screen variant="auth">
      <AuthHeader kicker={copy.kicker} onBack={() => navigate(copy.back)} />
      <div className="push">
        <h1 className="title title--lg" style={{ margin: 0 }}>{copy.title}</h1>
        <div className="lede">Mínimo 8 caracteres. Halley no puede resetearla — tu código de recuperación sí.</div>
      </div>
      {mode === 'signup' && (
        <TextInput
          variant="auth" value={handle} bad={err?.field === 'handle'} placeholder="Usuario (6–20 caracteres)"
          autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} aria-label="Usuario"
          style={{ marginTop: 24 }}
          onChange={(e) => { setHandle(e.target.value.replace(/[^a-zA-Z0-9_.]/g, '')); setErr(null); }}
        />
      )}
      <TextInput
        variant="auth" type="password" value={pw} bad={err?.field === 'pw'} placeholder="Contraseña"
        autoComplete="new-password" aria-label="Contraseña" style={{ marginTop: mode === 'signup' ? 8 : 24 }}
        onChange={(e) => { setPw(e.target.value); setErr(null); }}
      />
      <TextInput
        variant="auth" type="password" value={pw2} bad={err?.field === 'pw'} placeholder="Repetí la contraseña"
        autoComplete="new-password" aria-label="Repetí la contraseña" style={{ marginTop: 8 }}
        onChange={(e) => { setPw2(e.target.value); setErr(null); }} onKeyDown={onEnter}
      />
      <ErrorText>{err?.text}</ErrorText>
      <Button onClick={submit} disabled={busy} style={{ marginTop: 8 }}>Continuar</Button>
    </Screen>
  );
}
