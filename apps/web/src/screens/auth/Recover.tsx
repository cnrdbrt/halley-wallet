import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatRecoveryCode, recoveryCodeWellFormed } from '@halley/shared';
import { AuthHeader, Button, ErrorText, Screen, TextInput } from '@halley/ui';
import { api, errorMessage } from '../../api';
import { useDrafts } from '../../state/drafts';

export function Recover() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!recoveryCodeWellFormed(code)) return setErr('Recovery codes are 16 characters');
    setBusy(true);
    try {
      const { resetToken } = await api.auth.recover({ recoveryCode: code });
      setDrafts({ resetToken });
      navigate('/recover/password');
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Recover access" onBack={() => navigate('/login')} />
      <div className="push">
        <h1 className="title title--lg" style={{ margin: 0 }}>Enter your recovery code</h1>
        <div className="lede">
          The 16-character code you saved when you created the account. You'll set a new password and get a fresh code.
        </div>
      </div>
      <TextInput
        value={code} bad={!!err} placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off"
        spellCheck={false} maxLength={19} aria-label="Recovery code"
        style={{
          marginTop: 24, height: 52, padding: '0 14px', font: '800 18px var(--font)', letterSpacing: '.12em',
          textAlign: 'center', textTransform: 'uppercase',
        }}
        onChange={(e) => { setCode(formatRecoveryCode(e.target.value).slice(0, 19)); setErr(''); }}
        onKeyDown={(e) => e.key === 'Enter' && void submit()}
      />
      <ErrorText>{err}</ErrorText>
      <Button onClick={submit} disabled={busy} style={{ marginTop: 8 }}>Continue</Button>
    </Screen>
  );
}
