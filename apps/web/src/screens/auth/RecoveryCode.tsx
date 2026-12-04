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

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Almost done" />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Your recovery code</h1>
      <div className="lede">
        Write it down and keep it offline. If you lose your {issued.methodLabel}, this code is the only way back into
        your account.
      </div>
      <RecoveryCodeBox code={issued.recoveryCode} />
      <label className="check push" style={{ alignItems: 'flex-start', lineHeight: 1.4, fontSize: 13 }}>
        <input type="checkbox" checked={saved} onChange={() => setSaved(!saved)} style={{ margin: '2px 0 0' }} />
        I saved it somewhere safe. Halley can't show it again.
      </label>
      <Button
        disabled={!saved} style={{ marginTop: 14 }}
        onClick={() => {
          navigate('/', { replace: true });
          flash(issued.restored ? 'Access restored' : 'Welcome to Halley');
          setDrafts({ issued: null });
        }}
      >
        Open my wallet
      </Button>
    </Screen>
  );
}

export function RecoveryCodeBox({ code }: { code: string }) {
  return (
    <>
      <button
        type="button" aria-label="Copy recovery code"
        onClick={async () => (await copyText(code)) && flash('Recovery code copied')}
        style={{
          marginTop: 22, padding: '18px 12px', border: '1px solid var(--line)', borderRadius: 12, background: 'var(--panel)',
          color: 'var(--fg)', cursor: 'pointer', font: '800 20px/1.4 var(--font)', letterSpacing: '.12em', wordBreak: 'break-all',
        }}
      >
        {code}
      </button>
      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mute)', marginTop: 6 }}>tap to copy</div>
    </>
  );
}
