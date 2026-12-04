import { useNavigate } from 'react-router-dom';
import { AuthHeader, MethodButton, Screen } from '@halley/ui';
import { useServerConfig } from '../../hooks/queries';

export function Signup() {
  const navigate = useNavigate();
  const telegram = useServerConfig().data?.features.telegram !== false;
  return (
    <Screen variant="auth">
      <AuthHeader kicker="Crear cuenta · 1 de 2" onBack={() => navigate('/welcome')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>¿Cómo querés entrar?</h1>
      <div className="lede">Sin email. Elegí uno — después podés sumar el otro.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
        <MethodButton
          icon="•••"
          name="Contraseña"
          sub="Elegí una contraseña. Funciona en cualquier dispositivo."
          onClick={() => navigate('/signup/password')}
        />
        {telegram && (
          <MethodButton
            telegram
            icon="➤"
            name="Telegram"
            sub="Sin contraseña. Entrá con un código del bot de Halley."
            onClick={() => navigate('/signup/telegram')}
          />
        )}
      </div>
      <div className="note push" style={{ padding: 12 }}>
        <b>En ambos casos te damos un código de recuperación.</b> Es la única forma de volver si perdés la contraseña o
        Telegram.
      </div>
    </Screen>
  );
}
