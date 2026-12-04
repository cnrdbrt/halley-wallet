import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthHeader, Button, Screen } from '@halley/ui';
import { copyText } from '../../lib/clipboard';
import { useDrafts } from '../../state/drafts';
import { flash } from '../../state/ui';

/** Shown once, straight after sign-up or recovery. The code is dropped from memory on the way out. */
export function RecoveryCode() {
  const navigate = useNavigate();
  const issued = useDrafts((s) => s.issued);
  const setDrafts = useDrafts((s) => s.set);
  const [saved, setSaved] = useState(false);

  if (!issued) return <Navigate to="/" replace />;

  const method =
    issued.methodLabel === 'password' ? 'contraseña'
      : issued.methodLabel === 'Passkey' ? 'passkey'
        : issued.methodLabel;

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Casi listo" />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Tu código de recuperación</h1>
      <div className="lede">
        Anotalo y guardalo offline. Si perdés tu {method}, este código es la única forma de volver a tu cuenta.
      </div>
      <RecoveryCodeBox code={issued.recoveryCode} />
      <label className="check push" style={{ alignItems: 'flex-start', lineHeight: 1.4, fontSize: 13 }}>
        <input type="checkbox" checked={saved} onChange={() => setSaved(!saved)} style={{ margin: '2px 0 0' }} />
        Lo guardé en un lugar seguro. Halley no lo vuelve a mostrar.
      </label>
      <Button
        disabled={!saved}
        style={{ marginTop: 14 }}
        onClick={() => {
          navigate('/', { replace: true });
          flash(issued.restored ? 'Acceso restaurado' : 'Bienvenido a Halley');
          setDrafts({ issued: null });
        }}
      >
        Abrí mi billetera
      </Button>
    </Screen>
  );
}

export function RecoveryCodeBox({ code }: { code: string }) {
  return (
    <>
      <button
        type="button"
        aria-label="Copiar código de recuperación"
        onClick={async () => (await copyText(code)) && flash('Código copiado')}
        style={{
          marginTop: 22, padding: '18px 12px', border: '1px solid var(--line)', borderRadius: 12,
          background: 'var(--panel)', color: 'var(--fg)', cursor: 'pointer',
          font: '800 20px/1.4 var(--font)', letterSpacing: '.12em', wordBreak: 'break-all',
        }}
      >
        {code}
      </button>
      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mute)', marginTop: 6 }}>tocá para copiar</div>
    </>
  );
}
