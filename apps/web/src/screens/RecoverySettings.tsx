import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthHeader, Button, ErrorText, Screen } from '@halley/ui';
import { api, errorMessage } from '../api';
import { useMe } from '../hooks/queries';
import { flash } from '../state/ui';
import { RecoveryCodeBox } from './auth/RecoveryCode';

/**
 * Halley stores only a hash of the recovery code (§6.7), so an existing code can't be shown
 * again — the prototype's "view" becomes "generate a new one and see it once".
 */
export function RecoverySettings() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const method = me?.authMethod === 'TELEGRAM' ? 'Telegram' : 'password';

  async function regenerate() {
    if (busy) return;
    if (!code && !window.confirm('Generate a new recovery code? The old one stops working immediately.')) return;
    setBusy(true);
    setErr('');
    try {
      setCode((await api.security.regenerateRecovery()).recoveryCode);
      flash('New code issued');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Security" onBack={() => navigate('/settings')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Your recovery code</h1>
      <div className="lede">
        Write it down and keep it offline. If you lose your {method}, this code is the only way back into your account.
      </div>
      {code ? (
        <RecoveryCodeBox code={code} />
      ) : (
        <div className="note" style={{ marginTop: 22, padding: 14, fontSize: 13 }}>
          <b>Halley can't show your current code.</b> Only a scrambled fingerprint of it is stored, so nobody — including
          us — can read it back. If you've lost it, generate a new one below.
        </div>
      )}
      <ErrorText>{err}</ErrorText>
      <Button variant="ghost" size="md" className="push btn--13" onClick={regenerate} disabled={busy}>Generate a new code</Button>
      <div style={{ fontSize: 11, color: 'var(--mute)', marginTop: 8, lineHeight: 1.4, textAlign: 'center' }}>
        The old code stops working immediately.
      </div>
    </Screen>
  );
}
