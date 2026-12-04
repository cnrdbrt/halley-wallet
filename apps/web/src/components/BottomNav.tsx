import { NavLink, useLocation } from 'react-router-dom';

const ITEMS = [
  { to: '/', label: 'Inicio', icon: '⌂', end: true },
  { to: '/swap', label: 'Cripto', icon: '◈', end: false },
  { to: '/receive', label: 'Depositar', icon: '↓', end: false },
  { to: '/send', label: 'Enviar', icon: '↑', end: false },
] as const;

/** Routes that keep the Vita-style charcoal bottom bar. */
export const NAV_ROUTES = new Set(['/', '/swap', '/receive', '/send', '/cash', '/cards', '/orchestrator']);

export function shouldShowBottomNav(pathname: string) {
  if (NAV_ROUTES.has(pathname)) return true;
  if (pathname.startsWith('/cards')) return true;
  if (pathname.startsWith('/asset')) return true;
  return false;
}

export function BottomNav() {
  const { pathname } = useLocation();
  if (!shouldShowBottomNav(pathname)) return null;

  return (
    <nav className="bottom-nav" aria-label="Principal">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => (isActive ? 'is-active' : undefined)}
        >
          <span className="nav-ico" aria-hidden>
            {item.icon}
          </span>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
