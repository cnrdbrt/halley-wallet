import type { ReactNode } from 'react';
import { CreditCard, House, List, QrCode, UserRound } from 'lucide-react';

/** Marco de teléfono de 360 px (ancho de diseño de Halley). */
export function Phone({ children, nav, active = 'inicio', label }: { children: ReactNode; nav?: boolean; active?: string; label: string }) {
  return (
    <figure className="phone" aria-label={label}>
      <div className="phone-screen hp-screen">
        <div className="phone-status" aria-hidden="true">
          <span>9:41</span>
          <span className="phone-island" />
          <span className="phone-status-icons">
            <svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" /><rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" /><rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" /></svg>
            <svg width="24" height="11" viewBox="0 0 24 11"><rect x="0.5" y="0.5" width="20" height="10" rx="3" fill="none" stroke="currentColor" opacity=".5" /><rect x="2" y="2" width="16" height="7" rx="1.8" fill="currentColor" /><rect x="21.5" y="3.5" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".5" /></svg>
          </span>
        </div>
        <div className={'phone-body' + (nav ? ' has-nav' : '')}>{children}</div>
        {nav && <BottomNav active={active} className="phone-nav" />}
        <div className="phone-home" aria-hidden="true" />
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function BottomNav({ active, className }: { active: string; className?: string }) {
  const items = [
    { id: 'inicio', label: 'Inicio', icon: <House size={24} strokeWidth={1.75} /> },
    { id: 'tarjetas', label: 'Tarjetas', icon: <CreditCard size={24} strokeWidth={1.75} /> },
    { id: 'pagar', label: 'Pagar', qr: true },
    { id: 'movimientos', label: 'Movimientos', icon: <List size={24} strokeWidth={1.75} /> },
    { id: 'perfil', label: 'Perfil', icon: <UserRound size={24} strokeWidth={1.75} /> },
  ];
  return (
    <nav className={'hp-nav' + (className ? ' ' + className : '')} aria-label="Navegación principal (ejemplo)">
      {items.map((it) =>
        it.qr ? (
          <button key={it.id} type="button" className="hp-nav-item is-qr">
            <span className="hp-nav-qr"><QrCode size={28} strokeWidth={1.75} /></span>
            <span>{it.label}</span>
          </button>
        ) : (
          <button key={it.id} type="button" className="hp-nav-item" aria-current={active === it.id ? 'page' : undefined}>
            {it.icon}
            <span>{it.label}</span>
          </button>
        ),
      )}
    </nav>
  );
}
