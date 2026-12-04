import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AuthHeader, Button, ErrorText, Screen } from '@halley/ui';
import { api, errorMessage, isMock } from '../../api';
import { sessionStarted } from '../../app/session';
import { copyText } from '../../lib/clipboard';
import { useDrafts } from '../../state/drafts';
import { useServerConfig } from '../../hooks/queries';
import { flash, useUi } from '../../state/ui';

/** PumaPay-style: open bot → Start → web polls confirmToken and finishes without typing OTP. */
export function TelegramLink() {
  const navigate = useNavigate();
  const setDrafts = useDrafts((s) => s.set);
  const remember = useUi((s) => s.remember);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const finishing = useRef(false);
  const bot = useServerConfig().data?.telegramBot ?? 'halleywalletbot';
  const link = useQuery({
    queryKey: ['tg-signup-link'], queryFn: api.auth.signupTelegramStart, staleTime: Infinity, gcTime: 0,
  });

  const status = useQuery({
    queryKey: ['tg-signup-status', link.data?.linkCode],
    queryFn: () => api.auth.telegramStatus(link.data!.linkCode),
    enabled: !!link.data?.linkCode && !busy,
    refetchInterval: (q) => (q.state.data?.status === 'ready' || q.state.data?.status === 'expired' ? false : 1500),
  });

  useEffect(() => {
    const s = status.data;
    if (!s || s.status !== 'ready' || !link.data || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    void (async () => {
      try {
        const { recoveryCode, telegramUsername } = await api.auth.signupTelegramComplete({
          linkCode: link.data.linkCode,
          confirmToken: s.confirmToken,
        });
        remember({ lastTelegramUsername: telegramUsername });
        setDrafts({ issued: { recoveryCode, methodLabel: 'Telegram', restored: false } });
        sessionStarted();
        navigate('/signup/recovery', { replace: true });
      } catch (e) {
        finishing.current = false;
        setErr(errorMessage(e));
        setBusy(false);
      }
    })();
  }, [status.data, link.data, navigate, remember, setDrafts]);

  const waiting = !!link.data && status.data?.status !== 'expired' && !err;

  return (
    <Screen variant="auth">
      <AuthHeader kicker="Crear cuenta · Telegram" onBack={() => navigate('/signup')} />
      <h1 className="title" style={{ margin: '18px 0 0' }}>Abrí el bot de Halley</h1>
      <div className="lede">
        Como en PumaPay: tocá Start en Telegram y volvé acá — la cuenta se crea sola, sin escribir códigos.
      </div>
      <a
        className="btn btn--telegram btn--md btn--13"
        style={{ marginTop: 18 }}
        href={link.data?.deepLink ?? '#'}
        target="_blank"
        rel="noopener noreferrer"
      >
        Abrir @{bot} ↗
      </a>
      <button
        type="button" className="code-btn" style={{ marginTop: 8 }} aria-label="Copiar código de enlace"
        onClick={async () => link.data && (await copyText(link.data.linkCode)) && flash('Código copiado')}
      >
        {link.data?.linkCode ?? '···-····'}
      </button>
      <div className="note" style={{ marginTop: 16, padding: 12, fontSize: 13 }}>
        {status.data?.status === 'expired'
          ? 'El enlace expiró. Volvé e intentá de nuevo.'
          : waiting
            ? busy
              ? 'Confirmado — creando tu cuenta…'
              : 'Esperando que abras el bot y toques Start…'
            : 'Generando enlace…'}
      </div>
      <ErrorText>{err || (link.isError ? 'No pudimos hablar con Halley — volvé a intentar' : '')}</ErrorText>
      {isMock && (
        <div className="fine" style={{ textAlign: 'center' }}>
          Demo: sin bot real — el primer poll confirma solo.
        </div>
      )}
      {status.data?.status === 'expired' && (
        <Button className="push" onClick={() => navigate('/signup')}>Volver</Button>
      )}
    </Screen>
  );
}
