import { COLORS, CONTRAST_PAIRS, RADII, TRANSLUCENT, TYPE, contrast, fmtRatio } from './tokens';

export const PILLARS = [
  { title: 'Un solo saldo', body: 'Cripto, dólares, euros y pesos en una sola lista. La red se elige recién al enviar o ingresar.' },
  { title: 'Precio todo incluido', body: 'Mostramos lo que se descuenta y lo que llega. La cotización queda fija 30 segundos. No hay comisiones en pantalla.' },
  { title: 'Sin email ni frase semilla', body: 'Se ingresa con contraseña o Telegram y un código de recuperación de 16 caracteres.' },
  { title: 'Privacidad por defecto', body: 'Cada envío en cadena sale de una dirección nueva, así los pagos no se pueden vincular.' },
];

export const PERSONALITY = [
  { is: 'Premium', isnt: 'Ostentosa', how: 'Grafito profundo, un solo acento, mucho aire. Nada de brillos ni degradés de colores.' },
  { is: 'Clara', isnt: 'Técnica', how: 'Decimos "red", "dirección" y "cotización". Nunca "gas", "chain" o "slippage".' },
  { is: 'Cercana', isnt: 'Canchera', how: 'Voseo rioplatense natural. Sin chistes en pantallas de dinero.' },
  { is: 'Segura', isnt: 'Alarmista', how: 'Explicamos qué pasa con tu plata en cada paso, sin mayúsculas ni signos de exclamación.' },
];

export const VOICE_RULES = [
  { title: 'Hablamos de vos', body: 'Voseo rioplatense en todo: "Ingresá", "Revisá el pago", "¿Qué querés pagar?". Nunca "usted" ni "tú".' },
  { title: 'Verbo primero', body: 'Los botones dicen exactamente qué pasa: "Confirmar pago", "Revisar cambio", "Copiar alias". Nunca "Aceptar" u "OK".' },
  { title: 'Números antes que adjetivos', body: 'Mostramos el monto, la cotización y el tiempo que vale. "Cotización válida por 25 s" en lugar de "precio garantizado".' },
  { title: 'Errores que ayudan', body: 'Qué pasó, qué pasa con tu saldo y cómo seguir. Sin códigos técnicos, sin culpas, sin exclamaciones.' },
  { title: 'Sin jerga cripto', body: 'Red (Tron, Solana, BNB Chain), dirección, cotización. Nada de "gas", "wallet address", "on-chain" ni "slippage".' },
];

export const VOCAB: [string, string][] = [
  ['Ingresar', 'Depositar, Fondear'],
  ['Enviar', 'Transferir fondos, Retirar'],
  ['Cambiar', 'Swap, Convertir, Operar'],
  ['Pagar', 'Abonar, Checkout'],
  ['Movimientos', 'Historial, Actividad, Transacciones'],
  ['Saldo', 'Balance, Fondos'],
  ['Cotización', 'Rate, Tasa, Precio de mercado'],
  ['Red', 'Chain, Blockchain, Network'],
  ['Dirección', 'Address, Wallet'],
  ['Código de recuperación', 'Frase semilla, Seed phrase'],
  ['Próximamente', 'Coming soon, En desarrollo'],
];

export const EXAMPLES: { good: string; bad: string; why: string }[] = [
  { good: 'Enviá pesos a un CBU, CVU o alias.', bad: 'Realice una transferencia de fondos.', why: 'Voseo y los tres formatos que la gente conoce.' },
  { good: 'No pudimos confirmar el pago. Tu saldo no cambió. Probá de nuevo en unos minutos.', bad: 'Error 502: transacción fallida.', why: 'Qué pasó, qué pasa con tu plata y cómo seguir.' },
  { good: 'Cotización válida por 25 s', bad: 'Rate lock TTL: 25s', why: 'Número concreto y palabra de todos los días.' },
  { good: 'El banco confirma el titular antes de enviar.', bad: '¡Tu transferencia está 100% protegida!', why: 'Explicamos el mecanismo; no prometemos.' },
];

export const FORMATS: [string, string][] = [
  ['Saldo en dólares', 'US$ 3.450,00'],
  ['Pesos', 'ARS 12.500,00'],
  ['Cripto', '2.500,00 USDT · 2,00 SOL'],
  ['Variación', '+1,84% · −0,52%'],
  ['Cotización', '1 USDT = ARS 1.250,00'],
  ['Fecha y hora', '24/09/2026, 14:05 (24 h)'],
  ['Tarjeta', '•••• 4821'],
  ['Direcciones y CBU', 'JetBrains Mono, en grupos si ocupan más de una línea'],
];

export const FIWIND: { area: string; fiwind: string; halley: string }[] = [
  { area: 'Fondo', fiwind: 'Grafito plano #1c1c1c medido', halley: 'Más profundo y apenas cálido: #141312' },
  { area: 'Superficies', fiwind: 'Un escalón: #2c2c2c', halley: 'Dos escalones (#1e1d1c contenedor, #282726 elemento) para dar profundidad sin sombras' },
  { area: 'Acento', fiwind: 'Amarillo #fdc100 con texto negro', halley: 'Naranja Halley #ff5c1a; texto blanco solo a 19 px en negrita, tinta en textos chicos' },
  { area: 'Acciones rápidas', fiwind: 'Cuatro cuadrados con ícono blanco', halley: 'Tres (Ingresar, Enviar, Cambiar) con ícono naranja' },
  { area: 'Tarjeta en Inicio', fiwind: 'Fila "Pagás con USDC" con saldo', halley: 'Bloque "Tu tarjeta" con tarjeta visual grafito, isotipo y moneda con la que paga' },
  { area: 'Rendimiento', fiwind: 'Chip verde "Generaste + 180,57 ARS" sobre #004238', halley: 'Insignia "+1,84% hoy" con Tinte positivo' },
  { area: 'Barra inferior', fiwind: 'Cinco destinos con QR amarillo al centro', halley: 'Cinco destinos con QR naranja elevado y anillo del color del fondo' },
  { area: 'Conversor', fiwind: 'Teclado propio, chips de 10–100 %', halley: 'Mismo patrón, "Todo" en lugar de 100 % y cotización fija 30 s visible' },
  { area: 'Forma', fiwind: 'Radios chicos, botón rectangular', halley: 'Radios 10 / 14 / 18 y botón principal en pastilla de 56 px' },
  { area: 'Tipografía', fiwind: 'Sans geométrica (no la pudimos identificar con certeza)', halley: 'Manrope, la fuente original de la marca Halley' },
];

export const FIWIND_MEASURED: { label: string; value: string }[] = [
  { label: 'Fondo', value: '#1c1c1c' },
  { label: 'Superficie', value: '#2c2c2c' },
  { label: 'Botón interno', value: '#3e3e3e' },
  { label: 'Selector', value: '#484848' },
  { label: 'Acento', value: '#fdc100' },
  { label: 'Fondo de rendimiento', value: '#004238' },
];

export const FIXES: { before: string; after: string }[] = [
  { before: 'El saldo se partía en dos líneas y "+1,2 %" en otras dos.', after: 'Saldo de 32 px siempre en una línea; la variación va en su propia insignia.' },
  { before: 'Barra naranja pegada al costado de las tarjetas.', after: 'Tarjeta visual grafito con brillo sutil e isotipo.' },
  { before: 'Bordes grises visibles en todo (#3b3f43).', after: 'Líneas al 7 % de blanco; la jerarquía la dan los escalones de superficie.' },
  { before: 'Fuente del sistema.', after: 'Manrope en toda la interfaz; JetBrains Mono para direcciones y CBU.' },
  { before: '"Próximamente" repetido en cada opción.', after: 'La insignia aparece una vez y la fila se muestra en gris.' },
  { before: 'Íconos genéricos para cada moneda.', after: 'Logo a color de cada activo, en círculo de 40 px.' },
  { before: 'Botón con texto oscuro de 16 px.', after: 'Pastilla de 56 px con texto blanco de 19 px en negrita.' },
  { before: 'Flecha "›" para volver en los encabezados.', after: 'Chevron "‹" a la izquierda y título centrado.' },
];

export type InventoryItem = { route: string; screen: string; pattern: string };
export type InventoryGroup = { group: string; items: InventoryItem[] };

export const INVENTORY: InventoryGroup[] = [
  {
    group: 'Acceso (sin sesión)',
    items: [
      { route: '/welcome', screen: 'Bienvenida', pattern: 'Logotipo grande, botón principal "Crear cuenta" y secundario "Ya tengo cuenta"' },
      { route: '/signup', screen: '¿Cómo querés ingresar?', pattern: 'Dos opciones: contraseña o Telegram' },
      { route: '/signup/password · /recover/password · /profile/password', screen: 'Contraseña', pattern: 'Formulario con campos de 48 px y botón principal' },
      { route: '/signup/telegram', screen: 'Vinculá tu Telegram', pattern: 'Pasos numerados y código para copiar en JetBrains Mono' },
      { route: '/signup/recovery', screen: 'Tu código de recuperación', pattern: 'Código de 16 caracteres en mono, copiar y confirmación con casilla' },
      { route: '/login', screen: 'Hola de nuevo', pattern: 'Formulario de ingreso' },
      { route: '/login/otp', screen: 'Ingresá tu código', pattern: 'Campo de código de 6 dígitos en cifras tabulares' },
      { route: '/recover', screen: 'Código de recuperación', pattern: 'Campo mono y botón principal' },
    ],
  },
  {
    group: 'Inicio y dinero',
    items: [
      { route: '/', screen: 'Inicio', pattern: 'Saldo, acciones rápidas, Tu tarjeta, Tu dinero, Servicios y Recargas, ocultar saldos, moneda de referencia, deslizar para actualizar' },
      { route: '/asset/:symbol', screen: 'Activo', pattern: 'Saldo del activo, gráfico mínimo de precio y acciones' },
      { route: '/receive', screen: 'Ingresar cripto', pattern: 'Selector de red, QR sobre blanco y dirección en mono con copiar' },
      { route: '/send', screen: 'Enviar cripto', pattern: 'Activo, red del destinatario, dirección y monto' },
      { route: '/send/confirm', screen: 'Revisá el envío', pattern: 'Resumen label / valor, cotización fija y botón principal' },
      { route: '/swap', screen: 'Cambiar', pattern: 'Conversor con teclado, chips de porcentaje y cotización fija 30 s' },
      { route: '/pesos/enviar', screen: 'Enviar pesos', pattern: 'CBU, CVU o alias; titular confirmado por el banco; monto y concepto' },
      { route: '/pesos/ingresar', screen: 'Ingresar pesos', pattern: 'CVU, alias, titular y CUIT con copiar' },
      { route: '/send/done · /pesos/done', screen: 'Resultado', pattern: 'Ícono de estado, título y resumen' },
    ],
  },
  {
    group: 'Tarjetas y pagos',
    items: [
      { route: '/cards', screen: 'Tarjetas', pattern: 'Estado vacío con "Pedir tarjeta" o "Próximamente" según la configuración' },
      { route: '/cards/:id', screen: 'Tarjeta', pattern: 'Tarjeta visual, Pagar con, Ver datos (con reautenticación), Pausar, Ajustes en hoja, límite diario, consumos con rakeback, billetera del teléfono' },
      { route: '/pay', screen: 'Pagar', pattern: 'Opciones QR, Servicios y Recargas (Próximamente) y Transferir: pesos y cripto' },
    ],
  },
  {
    group: 'Movimientos',
    items: [
      { route: '/activity', screen: 'Movimientos', pattern: 'Lista agrupada por día y exportación a CSV' },
      { route: '/activity/:id', screen: 'Detalle', pattern: 'Resultado y resumen label / valor' },
    ],
  },
  {
    group: 'Perfil y seguridad',
    items: [
      { route: '/profile', screen: 'Perfil', pattern: 'Cuentas, moneda de referencia, ocultar saldos, activos, notificaciones y seguridad' },
      { route: '/accounts/new', screen: 'Agregar cuenta', pattern: 'Nueva cuenta o importar billetera' },
      { route: '/profile/assets', screen: 'Activos', pattern: 'Lista con interruptores y orden' },
      { route: '/profile/notifications', screen: 'Notificaciones', pattern: 'Interruptores por tipo de aviso (push)' },
      { route: '/profile/security', screen: 'Seguridad', pattern: 'Dos pasos, código de recuperación, contraseña, dispositivos, cerrar las demás sesiones' },
      { route: '/profile/2fa', screen: 'Verificación en dos pasos', pattern: 'App de códigos (QR) o Telegram' },
      { route: '/profile/recovery', screen: 'Código de recuperación', pattern: 'Regenerar con reautenticación' },
    ],
  },
];

export const CROSS_CUTTING = [
  'Barra "Modo demo" con Reiniciar',
  'Cierre de sesión por inactividad (5 min) con aviso',
  'Notificaciones push',
  'Hojas: Pagar con, moneda, cuentas',
  'Avisos breves (toast)',
  'Barra lateral en escritorio (≥ 900 px)',
  'Extensión del navegador 360 × 600',
  'Deslizar para actualizar',
];

/** Resumen compacto del manual para Claude (va dentro del prompt). */
export function brandContext() {
  const colors = [...COLORS, ...TRANSLUCENT].map((c) => `- ${c.name} ${c.css}: ${c.value} — ${c.role}`).join('\n');
  const type = TYPE.map((t) => `- ${t.name} (.${t.css}): ${t.size}/${t.line} px, peso ${t.weight}${t.tnum ? ', cifras tabulares' : ''} — ${t.use}`).join('\n');
  const radii = RADII.map((r) => `${r.css}: ${r.value}px (${r.use})`).join('; ');
  const pairs = CONTRAST_PAIRS.map((p) => `- ${p.label}: ${fmtRatio(contrast(p.fg, p.bg))}`).join('\n');
  const inv = INVENTORY.map((g) => `${g.group}: ` + g.items.map((i) => `${i.screen} (${i.route})`).join(', ')).join('\n');
  return `MANUAL DE MARCA HALLEY PREMIUM v1.0

QUÉ ES: Halley es una billetera custodial para Argentina. Un solo saldo con USDT (redes Tron, Solana, BNB Chain), dólares, euros y pesos. Se ingresa con contraseña o Telegram, sin email ni frase semilla. Cambios al instante con cotización fija 30 s y sin comisiones en pantalla. Tarjeta prepaga modelo billetera (pagás con la moneda que elijas), rakeback, pagos con QR y servicios (próximamente). Lema: "Cripto y plata. Un solo saldo." (adaptación es-AR de "Crypto and cash. One balance.", el lema de la landing)
PERSONALIDAD: premium sin ostentar, clara sin tecnicismos, cercana sin cancherear, segura sin alarmar.
INSPIRACIÓN: la estructura y calidad de la app Fiwind (grafito plano, acciones rápidas en cuadrados, QR central, conversor con teclado) con la piel de Halley (naranja, isotipo H, Manrope).

VOZ: ${VOICE_RULES.map((r) => `${r.title}: ${r.body}`).join(' ')}
VOCABULARIO (usar → evitar): ${VOCAB.map(([a, b]) => `${a} → ${b}`).join('; ')}.
FORMATOS es-AR: ${FORMATS.map(([a, b]) => `${a}: ${b}`).join('; ')}.

COLOR (tema oscuro único):
${colors}
Reglas: el naranja es el único acento; como máximo un bloque naranja lleno por pantalla (el botón principal o el QR de la barra). Jerarquía por escalones de superficie, no por sombras. Semánticos (positivo, negativo, aviso) nunca como acento decorativo.
CONTRASTE (WCAG, calculado):
${pairs}
Blanco sobre naranja solo en texto grande (19 px en negrita). Texto chico sobre naranja: Tinta #131210.

TIPOGRAFÍA: Manrope (400–800) para toda la interfaz; JetBrains Mono para direcciones, CBU, hashes y códigos.
${type}

FORMA: ${radii}. Espacios en base 4 (4, 8, 12, 16, 20, 24, 32, 40). Margen lateral de pantalla 16 px. Controles de 48 px; botón principal de 56 px en pastilla.
ÍCONOS: trazo lineal (Lucide), 1,75 px, 22–24 px. Naranja en acciones rápidas; texto en listas y barra; activos con su logo a color en círculo de 40 px.
MOVIMIENTO: 120 / 180 / 260 ms con cubic-bezier(0.2,0,0,1); presión scale(0.97–0.98); se apaga con prefers-reduced-motion.

COMPONENTES: botón principal (pastilla naranja 56 px), botón secundario (Superficie 2), acciones rápidas (3 cuadrados, ícono naranja), selector de moneda (Superficie 2, radio 10), insignias (Demo, Próximamente, +x% hoy), contenedor (Superficie 1, radio 18, línea 7 %), fila de activo (logo 40 px, título/sub, monto/valor, chevron), opción (fila suelta de 72 px), tarjeta visual (grafito con brillo, isotipo), servicios (círculos de 38 px), resumen label/valor, conversor con teclado y chips de porcentaje, barra inferior de 5 destinos con QR naranja elevado 64 px.
LOGO: isotipo = H geométrica blanca sobre círculo Naranja Halley; logotipo = isotipo + "Halley" en Manrope 800. Área de respeto = 1/4 del diámetro. Mínimo 20 px. No cambiar colores, no contornos, no degradés, no sombras, no sobre fondo naranja.

PANTALLAS DE LA APP (todas se conservan):
${inv}
Transversales: ${CROSS_CUTTING.join(', ')}.`;
}
