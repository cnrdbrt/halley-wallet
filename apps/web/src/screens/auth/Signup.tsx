import { useNavigate } from 'react-router-dom';
import { AuthHeader, MethodButton, Screen } from '@halley/ui';
import { useServerConfig } from '../../hooks/queries';
import { browserSupportsWebAuthn } from '../../lib/passkeys';
import { isMock } from '../../api';

export function Signup() {
  const navigate = useNavigate();
  const cfg = useServerConfig().data;
  const telegram = cfg?.features.telegram !== false;
  const passkeys = cfg?.features.passkeys !== false && (browserSupportsWebAuthn() || isMock);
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
        {passkeys && (
          <MethodButton
            icon="◉"
            name="Passkey"
            sub="Face ID, huella o llave de seguridad. Sin contraseña."
            onClick={() => navigate('/signup/passkey')}
          />
        )}
        {telegram && (
          <MethodButton
            telegram
            icon="➤"
            name="Telegram"
            sub="Abrí el bot, tocá Start y listo — como en PumaPay."
            onClick={() => navigate('/signup/telegram')}
          />
        )}
      </div>
      <div className="note push" style={{ padding: 12 }}>
        <b>En todos los casos te damos un código de recuperación.</b> Es la única forma de volver si perdés el acceso.
      </div>
    </Screen>
  );
}
