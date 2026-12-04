import { useNavigate } from 'react-router-dom';
import { Button, Screen } from '@halley/ui';

export function Welcome() {
  const navigate = useNavigate();
  return (
    <Screen variant="auth" className="welcome">
      <div className="welcome-mark" aria-hidden>H</div>
      <h1 className="welcome-name">Hali</h1>
      <p className="welcome-line">Tu dinero, entre países y redes.</p>
      <div className="welcome-actions">
        <Button onClick={() => navigate('/signup')}>Creá tu cuenta</Button>
        <Button variant="ghost" onClick={() => navigate('/login')}>Iniciá sesión</Button>
      </div>
    </Screen>
  );
}
