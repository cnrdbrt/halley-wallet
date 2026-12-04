import { useNavigate } from 'react-router-dom';
import { Button, Screen } from '@halley/ui';

export function Welcome() {
  const navigate = useNavigate();
  return (
    <Screen variant="auth" style={{ padding: '28px 24px 24px' }}>
      <div className="logo-mark" aria-hidden>
        H
      </div>
      <div style={{ marginTop: 18 }}>
        <div className="kicker" style={{ color: 'var(--acc)' }}>
          hardallow.online
        </div>
        <h1 style={{ font: '700 32px/1.05 var(--font)', letterSpacing: '-.02em', margin: '8px 0 0' }}>Halley</h1>
        <div style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--mute)', marginTop: 10 }}>
          Tu dinero entre países y redes, desde un solo lugar. USDT, TRX, SOL, BNB y cash — sin seed phrase.
        </div>
      </div>
      <div className="push" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 28 }}>
        <Button onClick={() => navigate('/signup')}>Creá tu cuenta</Button>
        <Button variant="ghost" onClick={() => navigate('/login')}>
          Iniciá sesión
        </Button>
      </div>
    </Screen>
  );
}
