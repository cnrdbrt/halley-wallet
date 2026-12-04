import { useNavigate } from 'react-router-dom';
import { AuthHeader, MethodButton, Screen } from '@halley/ui';
import { useServerConfig } from '../../hooks/queries';

export function Signup() {
  const navigate = useNavigate();
  const telegram = useServerConfig().data?.features.telegram !== false;
  return (
    <Screen variant="auth">
      <AuthHeader kicker="Create account · 1 of 2" onBack={() => navigate('/welcome')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>How do you want to sign in?</h1>
      <div className="lede">No email needed. Pick one — you can add the other later.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
        <MethodButton
          icon="•••" name="Password" sub="Choose a password. Works on any device."
          onClick={() => navigate('/signup/password')}
        />
        {telegram && (
          <MethodButton
            telegram icon="➤" name="Telegram" sub="No password. Log in with a code from the Halley bot."
            onClick={() => navigate('/signup/telegram')}
          />
        )}
      </div>
      <div className="note push" style={{ padding: 12 }}>
        <b>Either way you get a recovery code.</b> It's the only way back in if you lose your password or Telegram.
      </div>
    </Screen>
  );
}
