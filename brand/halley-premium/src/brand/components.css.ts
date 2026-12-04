// Halley Premium · componentes (clases hp-*). Requiere TOKENS_CSS.
// Es el mismo CSS que renderiza los ejemplos del manual y el que se exporta en "Tokens".

export const COMPONENTS_CSS = `
/* Pantalla */
.hp-screen { background: var(--hp-bg); color: var(--hp-text); font-family: var(--hp-font); -webkit-font-smoothing: antialiased; }
.hp-num { font-variant-numeric: tabular-nums; }
.hp-2 { color: var(--hp-text-2); }
.hp-3 { color: var(--hp-text-3); }
.hp-up { color: var(--hp-positive); }
.hp-down { color: var(--hp-negative); }

/* Isotipo */
.hp-mark { display: inline-grid; place-items: center; flex: none; border-radius: 50%; background: var(--hp-accent); color: #fff; }
.hp-mark svg { width: 100%; height: 100%; display: block; }

/* Encabezado */
.hp-header { display: flex; align-items: center; gap: 10px; min-height: 52px; }
.hp-header .hp-header-title { flex: 1; text-align: center; font: 700 18px/24px var(--hp-font); letter-spacing: -0.01em; }
.hp-icon-btn { display: inline-grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 50%; background: transparent; color: var(--hp-text); cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-icon-btn:hover { background: var(--hp-surface-2); }

/* Botones */
.hp-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: var(--hp-cta-h); padding: 0 24px; border: 0; border-radius: var(--hp-r-pill); background: var(--hp-accent); color: #fff; font: 700 19px/24px var(--hp-font); cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease), transform var(--hp-fast) var(--hp-ease); }
.hp-btn:hover { background: var(--hp-accent-hover); }
.hp-btn:active { background: var(--hp-accent-pressed); transform: scale(0.98); }
.hp-btn:disabled { background: var(--hp-surface-3); color: var(--hp-text-3); cursor: not-allowed; transform: none; }
.hp-btn--secondary { min-height: 52px; background: var(--hp-surface-2); color: var(--hp-text); font: 600 16px/20px var(--hp-font); box-shadow: inset 0 0 0 1px var(--hp-line); }
.hp-btn--secondary:hover { background: var(--hp-surface-3); }
.hp-btn--secondary:active { background: var(--hp-surface-3); }
.hp-link { display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; padding: 0; color: var(--hp-accent); font: 600 14px/20px var(--hp-font); cursor: pointer; }
.hp-link:hover { color: var(--hp-accent-hover); }

/* Acciones rápidas */
.hp-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.hp-action { appearance: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 86px; padding: 14px 6px; border: 0; border-radius: var(--hp-r-md); background: var(--hp-surface-1); box-shadow: inset 0 0 0 1px var(--hp-line); color: var(--hp-text); font: 600 14px/18px var(--hp-font); cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease), transform var(--hp-fast) var(--hp-ease); }
.hp-action svg { color: var(--hp-accent); }
.hp-action:hover { background: var(--hp-surface-2); }
.hp-action:active { transform: scale(0.97); }

/* Selector de moneda */
.hp-select { appearance: none; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 10px 0 12px; border: 0; border-radius: var(--hp-r-sm); background: var(--hp-surface-2); box-shadow: inset 0 0 0 1px var(--hp-line-strong); color: var(--hp-text); font: 600 14px/1 var(--hp-font); cursor: pointer; }
.hp-select:hover { background: var(--hp-surface-3); }

/* Insignias */
.hp-badge { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 10px; border-radius: var(--hp-r-pill); box-shadow: inset 0 0 0 1px var(--hp-line-strong); color: var(--hp-text-2); font: 600 12px/1 var(--hp-font); white-space: nowrap; }
.hp-badge--accent { box-shadow: none; background: var(--hp-accent-tint); color: var(--hp-accent); }
.hp-badge--positive { box-shadow: none; background: var(--hp-positive-tint); color: var(--hp-positive); }
.hp-badge--soon { height: 22px; padding: 0 9px; font-size: 11px; background: var(--hp-surface-2); box-shadow: none; }

/* Contenedores */
.hp-card { border-radius: var(--hp-r-lg); background: var(--hp-surface-1); box-shadow: inset 0 0 0 1px var(--hp-line); }
.hp-card--pad { padding: 14px; }
.hp-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.hp-section-title { font: 700 17px/22px var(--hp-font); letter-spacing: -0.005em; }

/* Filas */
.hp-list { border-radius: var(--hp-r-lg); background: var(--hp-surface-1); box-shadow: inset 0 0 0 1px var(--hp-line); overflow: hidden; }
.hp-row { appearance: none; position: relative; display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 12px 12px 12px 14px; border: 0; background: none; color: var(--hp-text); font: inherit; text-align: left; cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-row + .hp-row::before { content: ''; position: absolute; top: 0; left: 66px; right: 0; height: 1px; background: var(--hp-line); }
.hp-row:hover { background: var(--hp-surface-2); }
.hp-row .hp-row-main { flex: 1; min-width: 0; }
.hp-row .hp-row-title { display: block; font: 600 15px/20px var(--hp-font); }
.hp-row .hp-row-sub { display: block; margin-top: 2px; font: 500 13px/18px var(--hp-font); color: var(--hp-text-2); font-variant-numeric: tabular-nums; }
.hp-row .hp-row-end { text-align: right; font-variant-numeric: tabular-nums; }
.hp-row .hp-chev { color: var(--hp-text-3); flex: none; }
.hp-row[aria-disabled='true'] { cursor: default; }
.hp-row[aria-disabled='true']:hover { background: none; }
.hp-row[aria-disabled='true'] .hp-row-title { color: var(--hp-text-2); }
.hp-asset { width: 40px; height: 40px; flex: none; border-radius: 50%; overflow: hidden; }
.hp-asset svg { display: block; width: 100%; height: 100%; }

/* Opción (fila suelta elegible) */
.hp-option { appearance: none; display: flex; align-items: center; gap: 14px; width: 100%; min-height: 72px; padding: 14px 14px 14px 16px; border: 0; border-radius: var(--hp-r-lg); background: var(--hp-surface-1); box-shadow: inset 0 0 0 1px var(--hp-line); color: var(--hp-text); font: inherit; text-align: left; cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-option:hover { background: var(--hp-surface-2); }
.hp-glyph { display: grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 50%; background: var(--hp-surface-2); color: var(--hp-text); }
.hp-glyph--square { border-radius: var(--hp-r-md); width: 56px; height: 56px; }

/* Tarjeta visual */
.hp-cardvis { position: relative; display: flex; flex-direction: column; justify-content: space-between; aspect-ratio: 1.586; max-width: 100%; padding: 12px 14px; border-radius: var(--hp-r-md); overflow: hidden; color: var(--hp-text);
  background: linear-gradient(135deg, #3b3936 0%, #252422 46%, #1a1918 100%); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); }
.hp-cardvis::after { content: ''; position: absolute; inset: 0; background: linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.07) 44%, transparent 58%); pointer-events: none; }
.hp-cardvis .hp-cardvis-top { display: flex; justify-content: flex-end; }
.hp-cardvis .hp-cardvis-num { font: 600 15px/1 var(--hp-font); letter-spacing: 0.06em; font-variant-numeric: tabular-nums; }
.hp-cardvis.is-paused { filter: grayscale(1) brightness(0.8); }

/* Servicios */
.hp-services { display: grid; gap: 6px; }
.hp-service { appearance: none; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 4px 0; border: 0; background: none; color: var(--hp-text-2); font: 600 11px/14px var(--hp-font); cursor: pointer; }
.hp-service span:first-child { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--hp-surface-2); color: var(--hp-text); transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-service:hover span:first-child { background: var(--hp-surface-3); }
.hp-service:disabled { cursor: default; }
.hp-service:disabled span:first-child { color: var(--hp-text-3); }

/* Resumen (label / valor) */
.hp-specs { display: grid; gap: 14px; }
.hp-spec { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
.hp-spec > :first-child { color: var(--hp-text-2); font: 500 15px/20px var(--hp-font); }
.hp-spec > :last-child { font: 700 16px/20px var(--hp-font); font-variant-numeric: tabular-nums; text-align: right; }
.hp-divider { height: 1px; background: var(--hp-line); border: 0; margin: 0; }

/* Campo de monto y teclado */
.hp-amount { font: 700 36px/42px var(--hp-font); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.hp-amount.is-placeholder { color: var(--hp-text-3); }
.hp-swap-btn { display: grid; place-items: center; width: 40px; height: 40px; margin: 0 auto; border: 0; border-radius: 50%; background: var(--hp-surface-2); box-shadow: inset 0 0 0 1px var(--hp-line-strong); color: var(--hp-text); cursor: pointer; transition: transform var(--hp-base) var(--hp-ease); }
.hp-swap-btn:hover { transform: rotate(180deg); }
.hp-pcts { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.hp-pct { height: 32px; border: 0; border-radius: var(--hp-r-pill); background: var(--hp-surface-1); box-shadow: inset 0 0 0 1px var(--hp-line-strong); color: var(--hp-text); font: 600 13px/1 var(--hp-font); cursor: pointer; }
.hp-pct:hover, .hp-pct[aria-pressed='true'] { background: var(--hp-accent-tint); box-shadow: inset 0 0 0 1px var(--hp-accent); color: var(--hp-accent); }
.hp-keypad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hp-key { height: 50px; border: 0; border-radius: var(--hp-r-md); background: var(--hp-surface-1); color: var(--hp-text); font: 600 20px/1 var(--hp-font); cursor: pointer; transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-key:hover { background: var(--hp-surface-2); }
.hp-key:active { background: var(--hp-surface-3); }
.hp-key--ghost { background: none; }

/* Nota al pie */
.hp-foot { display: flex; align-items: center; justify-content: center; gap: 6px; color: var(--hp-text-2); font: 500 13px/18px var(--hp-font); }

/* Barra inferior */
.hp-nav { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; height: var(--hp-nav-h); padding: 0 6px 8px; background: var(--hp-surface-1); box-shadow: inset 0 1px 0 var(--hp-line); }
.hp-nav-item { appearance: none; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%; padding: 0; border: 0; background: none; color: var(--hp-text-2); font: 600 11px/14px var(--hp-font); cursor: pointer; transition: color var(--hp-fast) var(--hp-ease); }
.hp-nav-item:hover { color: var(--hp-text); }
.hp-nav-item[aria-current='page'] { color: var(--hp-accent); }
.hp-nav-qr { display: grid; place-items: center; width: var(--hp-qr); height: var(--hp-qr); margin-bottom: 2px; border-radius: 50%; background: var(--hp-accent); color: #fff; transform: translateY(-14px); box-shadow: 0 0 0 6px var(--hp-bg), 0 10px 28px rgba(255,92,26,0.30); transition: background-color var(--hp-fast) var(--hp-ease); }
.hp-nav-item:hover .hp-nav-qr { background: var(--hp-accent-hover); }
.hp-nav-item.is-qr { justify-content: flex-end; }
.hp-nav-item.is-qr span:last-child { margin-top: -12px; }

@media (prefers-reduced-motion: reduce) {
  .hp-btn:active, .hp-action:active { transform: none; }
  .hp-swap-btn:hover { transform: none; }
}
`;
