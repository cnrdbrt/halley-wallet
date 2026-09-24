import { ArrowDown, ArrowLeftRight, ArrowRight, ArrowUpRight, ChevronDown, ChevronRight, Info, Landmark, Smartphone, Zap, Wifi, Ellipsis } from 'lucide-react';
import { COMPONENTS_CSS } from '../brand/components.css';
import { CROSS_CUTTING, FIWIND, FIWIND_MEASURED, FIXES, INVENTORY } from '../brand/content';
import { TOKENS_CSS, TOKENS_JSON, TYPE_CSS } from '../brand/tokens';
import { ArsIcon, HalleyMark, UsdtIcon } from '../ui/marks';
import { Code, Section, Specimen, Sub } from '../ui/doc';
import { ScreenAuditor } from '../ui/ClaudeTools';
import { BottomNav } from '../screens/Phone';
import { CardScreen, HomeScreen, PayReviewScreen, SwapScreen } from '../screens/Screens';

const ic = { size: 22, strokeWidth: 1.75 } as const;

export function Components() {
  return (
    <Section id="componentes" eyebrow="Componentes" title="Las piezas" lede="Todo lo que aparece en las pantallas sale de estas piezas. Los ejemplos son componentes vivos con el mismo CSS que exporta la sección Tokens.">
      <div className="doc-grid-2">
        <Specimen label="Botón principal" spec="Pastilla de 56 px · Naranja Halley · texto blanco 19/24 en 700 · uno por pantalla">
          <div style={{ display: 'grid', gap: 10, width: '100%', maxWidth: 320 }}>
            <button type="button" className="hp-btn">Confirmar pago</button>
            <button type="button" className="hp-btn" disabled>Saldo insuficiente</button>
          </div>
        </Specimen>
        <Specimen label="Secundario y enlace" spec="Superficie 2 con línea · enlace naranja 14/20 en 600 con flecha">
          <div style={{ display: 'grid', gap: 14, width: '100%', maxWidth: 320, justifyItems: 'center' }}>
            <button type="button" className="hp-btn hp-btn--secondary">Ya tengo cuenta</button>
            <button type="button" className="hp-link">Ver tarjeta <ArrowRight size={16} strokeWidth={2} /></button>
          </div>
        </Specimen>
        <Specimen label="Acciones rápidas" spec="3 columnas · 86 px de alto · radio 14 · ícono naranja 22 px · rótulo 14/18 en 600">
          <div className="hp-actions" style={{ width: '100%', maxWidth: 330 }}>
            <button type="button" className="hp-action"><ArrowDown {...ic} />Ingresar</button>
            <button type="button" className="hp-action"><ArrowUpRight {...ic} />Enviar</button>
            <button type="button" className="hp-action"><ArrowLeftRight {...ic} />Cambiar</button>
          </div>
        </Specimen>
        <Specimen label="Selector de moneda e insignias" spec="Selector de 36 px, radio 10 · insignias de 24 px en pastilla, siempre con texto">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
            <button type="button" className="hp-select">USD <ChevronDown size={16} strokeWidth={2} /></button>
            <button type="button" className="hp-select"><UsdtIcon size={18} /> USDT <ChevronDown size={16} strokeWidth={2} /></button>
            <span className="hp-badge">Demo</span>
            <span className="hp-badge hp-badge--soon">Próximamente</span>
            <span className="hp-badge hp-badge--positive">+1,84% hoy</span>
            <span className="hp-badge hp-badge--accent">Elegida</span>
          </div>
        </Specimen>
        <Specimen label="Lista de activos" spec="Contenedor radio 18 · filas de 64 px · logo 40 px · monto en su moneda y valor en la de referencia · separador desde el texto" pad={false}>
          <div className="hp-list" style={{ width: '100%' }}>
            <div className="hp-row" role="button" tabIndex={0}>
              <span className="hp-asset"><UsdtIcon /></span>
              <span className="hp-row-main"><span className="hp-row-title">USDT</span><span className="hp-row-sub">Tether USD</span></span>
              <span className="hp-row-end"><span className="hp-row-title">2.500,00 USDT</span><span className="hp-row-sub">US$ 2.500,00</span></span>
              <ChevronRight className="hp-chev" size={18} />
            </div>
            <div className="hp-row" role="button" tabIndex={0}>
              <span className="hp-asset"><ArsIcon /></span>
              <span className="hp-row-main"><span className="hp-row-title">ARS</span><span className="hp-row-sub">Peso argentino</span></span>
              <span className="hp-row-end"><span className="hp-row-title">ARS 375.000,00</span><span className="hp-row-sub">US$ 300,00</span></span>
              <ChevronRight className="hp-chev" size={18} />
            </div>
          </div>
        </Specimen>
        <Specimen label="Opción" spec="Fila suelta de 72 px · ícono en círculo de 44 px · para menús como Pagar o Perfil" pad={false}>
          <div style={{ display: 'grid', gap: 10, width: '100%' }}>
            <button type="button" className="hp-option">
              <span className="hp-glyph"><Landmark size={20} strokeWidth={1.75} /></span>
              <span style={{ flex: 1 }}><span className="hp-t-row" style={{ display: 'block' }}>Enviar pesos</span><span className="hp-t-caption hp-2">A un CBU, CVU o alias</span></span>
              <ChevronRight className="hp-chev" size={18} />
            </button>
          </div>
        </Specimen>
        <Specimen label="Tarjeta visual" spec="Proporción 1,586 · grafito #3B3936 → #1A1918 con un brillo diagonal · isotipo arriba a la derecha">
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 14, alignItems: 'center', width: '100%', maxWidth: 330 }}>
            <div className="hp-cardvis">
              <div className="hp-cardvis-top"><HalleyMark size={22} /></div>
              <span className="hp-cardvis-num">•••• 4821</span>
            </div>
            <div>
              <span className="hp-t-caption hp-2">Pagás con USDT</span>
              <span className="hp-t-row" style={{ display: 'block', fontSize: 18, lineHeight: '24px', fontWeight: 700 }}>US$ 2.500,00</span>
            </div>
          </div>
        </Specimen>
        <Specimen label="Resumen" spec="Rótulo en Texto 2 · valor 16/20 en 700 alineado a la derecha · 14 px entre filas">
          <div className="hp-card" style={{ padding: 16, width: '100%', maxWidth: 330 }}>
            <div className="hp-specs">
              <div className="hp-spec"><span>Se descuentan</span><span>10,00 USDT</span></div>
              <div className="hp-spec"><span>El comercio recibe</span><span>ARS 12.500,00</span></div>
            </div>
          </div>
        </Specimen>
        <Specimen label="Servicios" spec="Círculos de 38 px en Superficie 2 · ícono 18 px · rótulo 11/14 · deshabilitados en Texto 3">
          <div className="hp-card" style={{ padding: 12, width: '100%', maxWidth: 260 }}>
            <div className="hp-services" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              {[[Zap, 'Luz'], [Smartphone, 'Celular'], [Wifi, 'Internet'], [Ellipsis, 'Más']].map(([I, n]) => {
                const Icon = I as typeof Zap;
                return <button key={n as string} type="button" className="hp-service"><span><Icon size={18} strokeWidth={1.75} /></span><span>{n as string}</span></button>;
              })}
            </div>
          </div>
        </Specimen>
        <Specimen label="Conversor" spec="Chips en pastilla de 32 px (el elegido en tinte naranja) · teclas de 50 px, radio 14 · la coma sin fondo">
          <div style={{ width: '100%', maxWidth: 300 }}>
            <div className="hp-pcts">
              {['10%', '25%', '50%', '75%', 'Todo'].map((p, i) => <button key={p} type="button" className="hp-pct" aria-pressed={i === 2}>{p}</button>)}
            </div>
            <div className="hp-keypad" style={{ marginTop: 8 }}>
              {['1', '2', '3', ',', '0'].map((k) => <button key={k} type="button" className={'hp-key' + (k === ',' ? ' hp-key--ghost' : '')}>{k}</button>)}
              <button type="button" className="hp-key hp-key--ghost" aria-label="Invertir"><ArrowLeftRight size={20} style={{ margin: '0 auto' }} /></button>
            </div>
          </div>
        </Specimen>
        <Specimen label="Barra inferior" spec="68 px · 5 destinos · QR naranja de 64 px elevado 14 px con anillo de 6 px del color del fondo · activo en naranja" pad={false}>
          <div style={{ width: '100%', paddingTop: 24 }}><BottomNav active="inicio" /></div>
        </Specimen>
        <Specimen label="Nota al pie" spec="Texto 2 · 13/18 · ícono 14 px · siempre centrada">
          <div style={{ display: 'grid', gap: 10 }}>
            <p className="hp-foot"><Info size={14} /> Simulación · no mueve dinero</p>
            <p className="hp-foot" style={{ color: 'var(--hp-text-3)' }}>El banco confirma el titular antes de enviar.</p>
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

export function Screens() {
  return (
    <Section id="pantallas" eyebrow="Pantallas" title="Así queda la app" lede="Cuatro pantallas armadas solo con las piezas de este manual, a 360 px de ancho. Son interactivas: el ojo oculta saldos, la cotización corre, el teclado escribe y la tarjeta se pausa. Todos los datos son de ejemplo.">
      <div className="phones">
        <HomeScreen />
        <PayReviewScreen />
        <SwapScreen />
        <CardScreen />
      </div>
    </Section>
  );
}

export function Inventory() {
  return (
    <Section id="inventario" eyebrow="Inventario" title="Todas las funciones se conservan" lede="El manual cambia la piel, no el producto. Estas son las 32 rutas de apps/web en la última entrega, con la forma en que se arma cada una con el sistema nuevo.">
      {INVENTORY.map((g) => (
        <Sub key={g.group} title={g.group}>
          <div className="doc-table-wrap">
            <table className="doc-table inventory">
              <thead><tr><th>Ruta</th><th>Pantalla</th><th>Cómo se arma</th></tr></thead>
              <tbody>
                {g.items.map((i) => (
                  <tr key={i.route}><td><code>{i.route}</code></td><td><b>{i.screen}</b></td><td className="hp-2">{i.pattern}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sub>
      ))}
      <Sub title="Transversales">
        <div className="chips">{CROSS_CUTTING.map((c) => <span key={c} className="hp-badge">{c}</span>)}</div>
      </Sub>
    </Section>
  );
}

export function Reference() {
  return (
    <Section id="referencia" eyebrow="Referencia" title="De Fiwind a Halley" lede="Fiwind marcó el nivel: grafito plano, jerarquía clara y cero adornos. Estos son los colores medidos sobre las capturas y lo que Halley toma y cambia.">
      <Sub title="Medido en las capturas de Fiwind" note="Promedio de 5 × 5 píxeles en las capturas frontales. Son valores de pantalla, no los tokens oficiales de Fiwind.">
        <div className="measured">
          {FIWIND_MEASURED.map((m) => (
            <div key={m.label}><span style={{ background: m.value }} /><b>{m.value}</b><small>{m.label}</small></div>
          ))}
        </div>
      </Sub>
      <Sub title="Qué tomamos y qué cambiamos">
        <div className="doc-table-wrap">
          <table className="doc-table">
            <thead><tr><th>Área</th><th>Fiwind</th><th>Halley Premium</th></tr></thead>
            <tbody>{FIWIND.map((f) => <tr key={f.area}><td><b>{f.area}</b></td><td className="hp-2">{f.fiwind}</td><td>{f.halley}</td></tr>)}</tbody>
          </table>
        </div>
      </Sub>
      <Sub title="Qué corrige respecto de “Halley Everyday”">
        <div className="fixes">
          {FIXES.map((f) => (
            <div key={f.before}>
              <p className="fix-before">{f.before}</p>
              <p className="fix-after">{f.after}</p>
            </div>
          ))}
        </div>
      </Sub>
    </Section>
  );
}

export function Tokens() {
  return (
    <Section id="tokens" eyebrow="Tokens" title="Para el código" lede="La misma fuente que dibuja este manual. En la app reemplazan a los tokens --h-* de packages/ui: primero los tokens, después los componentes, después las pantallas.">
      <Code label="tokens.css" code={TOKENS_CSS + '\n\n/* Estilos de texto */\n' + TYPE_CSS} />
      <details className="doc-details">
        <summary>components.css · clases hp-*</summary>
        <Code label="components.css" code={COMPONENTS_CSS.trim()} />
      </details>
      <details className="doc-details">
        <summary>tokens.json</summary>
        <Code label="tokens.json" code={TOKENS_JSON} />
      </details>
      <p className="doc-note" style={{ marginTop: 12 }}>
        Fuentes: <code>https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&amp;family=JetBrains+Mono:wght@400;500&amp;display=swap</code>
      </p>
    </Section>
  );
}

export function ClaudeSection({ onOpenChat }: { onOpenChat: () => void }) {
  return (
    <Section id="claude" eyebrow="Claude" title="El manual responde" lede="Claude vive dentro de este manual. Responde con estas reglas, revisa textos y audita capturas. Usa tu cuenta de Claude y la primera vez te pide permiso.">
      <div className="doc-grid-2" style={{ alignItems: 'start' }}>
        <div className="ai-box">
          <div className="ai-box-head">
            <h4>Preguntale al manual</h4>
            <p>Un chat que conoce cada token, componente y regla de voz. Sirve para decidir rápido sin buscar entre secciones.</p>
          </div>
          <button type="button" className="hp-btn" style={{ minHeight: 48, fontSize: 16 }} onClick={onOpenChat}>Abrir el chat</button>
        </div>
        <div className="ai-box">
          <div className="ai-box-head">
            <h4>Revisor de voz</h4>
            <p>Está en la sección Voz y tono. Pegás un texto y te lo devuelve con voseo, vocabulario y formatos de Halley.</p>
          </div>
          <a className="hp-link" href="#voz">Ir al revisor <ArrowRight size={16} /></a>
        </div>
      </div>
      <ScreenAuditor />
      <p className="doc-note" style={{ marginTop: 12 }}>Claude puede equivocarse. Las reglas de este manual mandan sobre cualquier respuesta.</p>
    </Section>
  );
}
