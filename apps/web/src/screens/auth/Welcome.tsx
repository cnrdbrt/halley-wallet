import { useNavigate } from 'react-router-dom';
import { Button, Screen } from '@halley/ui';

export function Welcome() {
  const navigate = useNavigate();
  return (
    <Screen variant="auth" style={{ padding: '28px 24px 24px' }}>
      <div className="logo-mark">H</div>
      <div className="push">
        <h1 style={{ font: '800 32px/1.05 var(--font)', letterSpacing: '-.02em', margin: 0 }}>Halley</h1>
        <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--mute)', marginTop: 10 }}>
          USDT, TRX, SOL, BNB and cash in one account. No email, no seed phrase — just a password or your Telegram,
          plus a recovery code.
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 28 }}>
        <Button onClick={() => navigate('/signup')}>Create account</Button>
        <Button variant="ghost" onClick={() => navigate('/login')}>Log in</Button>
      </div>
    </Screen>
  );
}
