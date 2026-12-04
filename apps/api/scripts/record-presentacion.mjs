// Full Halley walkthrough with on-screen captions. Voiceover is generated first
// and muxed onto the timeline so each line starts with its scene.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright-core');

const wallet = process.env.WALLET_URL ?? 'http://127.0.0.1:5173';
const adminUrl = process.env.ADMIN_URL ?? 'http://localhost:5175';
const outDir = '/opt/cursor/artifacts';
const audioDir = '/tmp/halley-narration';
mkdirSync(outDir, { recursive: true });
mkdirSync(audioDir, { recursive: true });

const LINES = [
  ['welcome', 'Halley es la billetera. Acá se crea la cuenta o se inicia sesión.'],
  ['login', 'Iniciar sesión pide el usuario y la contraseña.'],
  ['signup', 'Crear la cuenta: con contraseña, o con Telegram.'],
  ['password', 'Usuario y contraseña. Halley no usa frase semilla.'],
  ['recovery', 'Este código recupera la cuenta. Hay que guardarlo.'],
  ['home', 'Inicio: saludo, cuenta verificada y los dos saldos.'],
  ['historial', 'Historial: USDT, un envío, un cambio, BNB y dólares.'],
  ['detalle', 'El detalle trae la red, las direcciones y el identificador.'],
  ['activos', 'Activos: cantidad y valor de cada moneda, incluido USDT.'],
  ['usdt', 'Ficha de Tether. Desde acá se envía, recibe o cambia.'],
  ['menu', 'El menú lista las cuentas y deja cambiar la activa.'],
  ['recibir-cripto', 'Depositar cripto: dirección y código QR de la red.'],
  ['enviar', 'Enviar pide moneda, red, destino y monto.'],
  ['swap-cripto', 'Cambiar muestra lo que das, lo que recibís y el precio.'],
  ['cash', 'Cash: depositar o retirar dólares, euros o pesos.'],
  ['cards', 'Tarjetas: emitir una virtual y ver las existentes.'],
  ['manage', 'Acá se ocultan monedas o se reordena el inicio.'],
  ['settings', 'Ajustes: nombre, tema, moneda y seguridad.'],
  ['twofa', 'El segundo factor protege el ingreso y se activa acá.'],
  ['cuenta', 'Orquestador: pesos y USDT empiezan en cero.'],
  ['cobrar', 'Cobrar arma un link. Paga el cliente, no el titular.'],
  ['link', 'Link listo. El saldo no cambia hasta que un operador acredite.'],
  ['pasarela', 'Pasarela simulada: el cliente ve los pesos y transfiere.'],
  ['pagado', 'La recaudadora cobró. Queda pendiente, todavía sin saldo.'],
  ['deposito', 'Depósito del titular. El CUIT tiene que coincidir.'],
  ['espera', 'Espera la transferencia. Avisar que se pagó no acredita.'],
  ['pendiente', 'Quedó pendiente, en la recaudadora, sin asignar.'],
  ['operador', 'Cola del operador: cobro y depósito, los dos pendientes.'],
  ['acredita-deposito', 'Acreditó el depósito a mano. El cobro sigue en espera.'],
  ['pesos', 'Los pesos ya están en el saldo. El USDT sigue en cero.'],
  ['swap-a', 'Diez mil pesos a USDT. Es un asiento, sin red.'],
  ['swap-a-hecho', 'Salieron pesos y entró USDT. El spread queda en la casa.'],
  ['swap-b', 'Al revés: dos USDT a pesos. El spread queda en USDT.'],
  ['swap-b-hecho', 'El cambio inverso quedó acreditado.'],
  ['recibir-usdt', 'Recibir USDT usa la Web3 propia, no la de Vita.'],
  ['gate-usdt', 'El tercero envía USDT a esa dirección, sin convertirlo.'],
  ['usdt-pendiente', 'La red vio el USDT. Falta que un operador lo acredite.'],
  ['usdt-ok', 'Acreditó el USDT. Entra al saldo en la misma moneda.'],
  ['retiro-cripto', 'El retiro cripto revisa el historial y sale por la Web3.'],
  ['retiro-cripto-hecho', 'Salieron cinco USDT y el ledger descontó la cuenta.'],
  ['retiro-pesos', 'El retiro en pesos va a un CBU por Vita, no por la Web3.'],
  ['retiro-pesos-hecho', 'Los pesos salieron al banco y el saldo bajó.'],
  ['ops', 'Historial: cobro, depósito, cambios, recepción y retiros.'],
  ['admin-login', 'Back office: consola de operadores. El usuario no entra.'],
  ['dashboard', 'El panel muestra custodia, pendientes y el menú.'],
  ['cola', 'La cola repite cada operación. El cobro sigue pendiente.'],
  ['cierra', 'Desde el back office se acredita el cobro. Sin ese clic, no suma.'],
];

function run(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { err += b; });
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`${cmd} ${args.join(' ')}: ${err || out}`))));
    if (input != null) child.stdin.end(input);
    else child.stdin.end();
  });
}

async function speakAll() {
  const ready = [];
  for (const [id, text] of LINES) {
    const file = `${audioDir}/${id}.mp3`;
    const stamp = `${audioDir}/${id}.stamp`;
    writeFileSync(`${audioDir}/${id}.txt`, text);
    let dur;
    if (existsSync(file) && existsSync(stamp) && readFileSync(stamp, 'utf8').startsWith(`${text}\n`)) {
      dur = Number(readFileSync(stamp, 'utf8').split('\n')[1]);
    } else {
      await run('python3', ['-m', 'edge_tts', '--voice', 'es-AR-ElenaNeural', '--rate=-8%', '--file', `${audioDir}/${id}.txt`, '--write-media', file]);
      dur = Number(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
      writeFileSync(stamp, `${text}\n${dur}`);
    }
    let hold = Math.max(5200, Math.round((dur + 0.55) * 1000));
    if (hold > 8000) {
      if (dur <= 7.7) hold = 8000;
      else throw new Error(`Narración larga (${dur.toFixed(2)} s) en ${id}: ${text}`);
    }
    ready.push({ id, text, file, dur, hold });
    console.log(`VOZ ${id} ${dur.toFixed(2)}s hold ${hold}ms`);
  }
  return Object.fromEntries(ready.map((row) => [row.id, row]));
}

const voice = await speakAll();
const minTotal = Object.values(voice).reduce((sum, row) => sum + row.hold, 0);
console.log(`HOLD TOTAL ${(minTotal / 1000).toFixed(1)}s`);
if (minTotal < 180000) throw new Error('El recorrido quedaría bajo los 3 minutos');

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 860 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 860 } },
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
const t0 = Date.now();
const scenes = [];
const pause = (ms) => page.waitForTimeout(ms);

async function caption(text) {
  await page.evaluate((text) => {
    let el = document.getElementById('rec-caption');
    if (!el) {
      el = document.createElement('div');
      el.id = 'rec-caption';
      el.style.cssText = [
        'position:fixed', 'left:28px', 'right:28px', 'bottom:16px', 'z-index:2147483647',
        'background:#141414', 'color:#f7f4ee', 'padding:16px 20px', 'border-radius:14px',
        'font:500 22px/1.35 Georgia, serif', 'text-align:center', 'box-shadow:0 8px 30px rgba(0,0,0,.28)',
      ].join(';');
      document.body.appendChild(el);
    }
    el.textContent = text;
  }, text);
}

async function scene(id) {
  const row = voice[id];
  await caption(row.text);
  const at = (Date.now() - t0) / 1000;
  scenes.push({ id, at, text: row.text, file: row.file, hold: row.hold });
  console.log(`SCENE ${scenes.length} @ ${at.toFixed(1)}s  ${id}`);
  await pause(row.hold);
}

async function accredit(flow) {
  const card = page.locator('b', { hasText: new RegExp(`^${flow}$`) }).first().locator('xpath=../..');
  await card.scrollIntoViewIfNeeded();
  await card.getByRole('button', { name: 'Acreditar' }).click();
  await card.locator('span', { hasText: 'Acreditado' }).first().waitFor();
}

let ops = [];
await page.route('http://localhost:3000/**', async (route) => {
  const req = route.request();
  const path = new URL(req.url()).pathname;
  const json = (body, status = 200) => route.fulfill({
    status, contentType: 'application/json', body: JSON.stringify(body),
  });
  if (path === '/config') return json({ adminTotp: false, mode: 'mock' });
  if (path === '/admin/auth/login') return json({ token: 'demo-token' });
  if (path === '/admin/auth/me') return json({ id: 'op1', email: 'operador@halley.demo', role: 'OWNER' });
  if (path === '/admin/metrics') {
    return json({
      mode: 'mock',
      features: { cash: true, imports: true },
      settings: { withdrawals_paused: false, maintenance: false, auto_approve_usd: 250 },
      signer: { ok: true, mode: 'mock' },
      solvency: { at: Date.now(), ok: true, rows: [] },
      totals: { users: 1, pendingApproval: 1, inFlight: 0, openFlags: 0, pendingApprovals: 0, custodyUsd: 11968 },
      volume24h: { conversionsUsd: 14, conversions: 2, withdrawalsUsd: 13, withdrawals: 2, depositsUsd: 50, deposits: 2 },
      assets: [
        { asset: 'USDT', kind: 'crypto', userBalances: '3200', userBalancesUsd: 3200, spreadRevenue: '0.4', price: '1' },
        { asset: 'SOL', kind: 'crypto', userBalances: '24.8', userBalancesUsd: 3674, spreadRevenue: '0', price: '148' },
      ],
      oracle: { USDT: true, SOL: true, BNB: true, TRX: true },
    });
  }
  if (path === '/orchestrator/operations' && req.method() === 'GET') return json(ops);
  const acc = path.match(/^\/orchestrator\/operations\/([^/]+)\/accredit$/);
  if (acc && req.method() === 'POST') {
    ops = ops.map((op) => (op.id === acc[1] ? { ...op, status: 'acreditado' } : op));
    return json(ops.find((op) => op.id === acc[1]) ?? {});
  }
  return json({ items: [], rows: [] });
});

try {
  await page.goto(wallet, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Creá tu cuenta' }).waitFor();
  await scene('welcome');
  await page.getByRole('button', { name: 'Iniciá sesión' }).click();
  await page.getByRole('heading', { name: 'Hola de nuevo' }).waitFor();
  await scene('login');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
  await page.getByRole('heading', { name: '¿Cómo querés entrar?' }).waitFor();
  await scene('signup');
  await page.getByRole('button', { name: '••• Contraseña' }).click();
  await page.getByLabel('Usuario').waitFor();
  await scene('password');
  await page.getByLabel('Usuario').fill('recorrido');
  await page.getByLabel('Contraseña', { exact: true }).fill('correct horse');
  await page.getByLabel('Repetí la contraseña').fill('correct horse');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('heading', { name: 'Tu código de recuperación' }).waitFor();
  await scene('recovery');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Abrí mi billetera' }).click();
  await page.getByRole('heading', { name: /Hola/ }).waitFor();
  await scene('home');

  await page.getByRole('tab', { name: 'Historial' }).click();
  await page.getByRole('button', { name: /Received USDT/ }).scrollIntoViewIfNeeded();
  await scene('historial');
  await page.getByRole('button', { name: /Received USDT/ }).click();
  await page.getByRole('heading', { name: 'Received USDT' }).waitFor();
  await scene('detalle');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('tab', { name: 'Activos' }).click();
  await page.getByRole('button', { name: /Tether USD/ }).scrollIntoViewIfNeeded();
  await scene('activos');
  await page.getByRole('button', { name: /Tether USD/ }).click();
  await page.getByRole('heading', { name: 'Tether USD' }).waitFor();
  await scene('usdt');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByText('Main account').waitFor();
  await scene('menu');
  await page.locator('.sheet-close').click();

  await page.getByRole('link', { name: 'Depositar' }).click();
  await page.getByRole('heading', { name: 'Receive' }).waitFor();
  await page.getByTestId('deposit-address').waitFor();
  await scene('recibir-cripto');
  await page.getByRole('link', { name: 'Enviar' }).click();
  await page.getByRole('heading', { name: 'Send' }).waitFor();
  await scene('enviar');
  await page.getByRole('link', { name: 'Cripto' }).click();
  await page.getByRole('heading', { name: 'Swap' }).waitFor();
  await scene('swap-cripto');
  await page.goto(`${wallet}/cash`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Cash' }).waitFor();
  await scene('cash');
  await page.goto(`${wallet}/cards`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Card' }).waitFor();
  await scene('cards');
  await page.goto(`${wallet}/manage`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Manage assets' }).waitFor();
  await scene('manage');
  await page.goto(`${wallet}/settings`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  await scene('settings');
  await page.goto(`${wallet}/settings/2fa`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Two-factor login' }).waitFor();
  await scene('twofa');

  await page.goto(`${wallet}/`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Cobrá, depositá y retirá/ }).click();
  await page.getByRole('heading', { name: 'Cuenta' }).waitFor();
  await scene('cuenta');
  await page.getByRole('button', { name: 'Cobrar', exact: true }).click();
  await scene('cobrar');
  await page.getByRole('button', { name: 'Generar link para mi cliente' }).click();
  const linkLine = page.getByText(/^Link:/).first();
  await linkLine.waitFor();
  await linkLine.scrollIntoViewIfNeeded();
  await scene('link');
  const payLink = (await linkLine.innerText()).replace(/^Link:\s*/, '').trim();
  await page.goto(payLink, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Pagar a Halley' }).waitFor();
  await scene('pasarela');
  await page.getByRole('button', { name: 'Transferir' }).click();
  await page.getByText('Pago recibido por la recaudadora').waitFor();
  await scene('pagado');

  await page.goto(`${wallet}/orchestrator`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Cuenta' }).waitFor();
  await page.getByRole('button', { name: 'Depositar', exact: true }).click();
  await scene('deposito');
  await page.getByRole('button', { name: 'Preparar depósito' }).click();
  await page.getByRole('button', { name: 'Ya transferí' }).waitFor();
  await page.getByRole('button', { name: 'Ya transferí' }).scrollIntoViewIfNeeded();
  await scene('espera');
  await page.getByRole('button', { name: 'Ya transferí' }).click();
  await page.getByText('Pendiente de operador').first().waitFor();
  await scene('pendiente');
  await page.getByRole('button', { name: 'Vista del operador' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Vista del operador' }).click();
  await page.getByRole('heading', { name: 'Operador' }).waitFor();
  await scene('operador');
  await accredit('deposit');
  await scene('acredita-deposito');

  await page.goto(`${wallet}/orchestrator`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Cuenta' }).waitFor();
  await scene('pesos');
  await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await page.getByLabel('Monto en ARS').fill('10000');
  await scene('swap-a');
  await page.getByRole('button', { name: 'Pasar pesos a USDT' }).click();
  await page.getByText('swap_fiat_to_crypto').first().waitFor();
  await page.getByText('swap_fiat_to_crypto').first().scrollIntoViewIfNeeded();
  await scene('swap-a-hecho');
  await page.getByRole('button', { name: /Cambiar sentido/ }).click();
  await page.getByLabel('Monto en USDT').fill('2');
  await scene('swap-b');
  await page.getByRole('button', { name: 'Pasar USDT a pesos' }).click();
  await page.getByText('swap_crypto_to_fiat').first().waitFor();
  await page.getByText('swap_crypto_to_fiat').first().scrollIntoViewIfNeeded();
  await scene('swap-b-hecho');

  await page.getByRole('button', { name: 'Recibir USDT', exact: true }).click();
  await page.getByRole('button', { name: 'Pedir dirección USDT' }).click();
  await page.getByText(/^Dirección:/).first().waitFor();
  await page.getByText(/^Dirección:/).first().scrollIntoViewIfNeeded();
  await scene('recibir-usdt');
  const usdtLine = page.getByText(/^Link:/).first();
  const usdtLink = (await usdtLine.innerText()).replace(/^Link:\s*/, '').trim();
  await page.goto(usdtLink, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Enviar USDT' }).waitFor();
  await scene('gate-usdt');
  await page.getByRole('button', { name: 'Enviar USDT' }).click();
  await page.getByText('USDT visto en la red').waitFor();
  await scene('usdt-pendiente');

  await page.goto(`${wallet}/orchestrator/operador`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Operador' }).waitFor();
  await accredit('usdt_receive');
  await scene('usdt-ok');

  await page.goto(`${wallet}/orchestrator`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Cuenta' }).waitFor();
  await page.getByRole('button', { name: 'Retirar USDT', exact: true }).first().click();
  await page.getByLabel('Monto USDT').fill('5');
  await scene('retiro-cripto');
  await page.getByRole('button', { name: 'Retirar USDT', exact: true }).last().click();
  await page.getByText('Enviado').first().waitFor();
  await page.getByText('Enviado').first().scrollIntoViewIfNeeded();
  await scene('retiro-cripto-hecho');
  await page.getByRole('button', { name: 'Retirar pesos', exact: true }).first().click();
  await page.getByLabel('Monto en pesos').fill('8000');
  await page.getByLabel('Titular').fill('Recorrido Demo');
  await page.getByLabel('Titular').scrollIntoViewIfNeeded();
  await scene('retiro-pesos');
  await page.getByRole('button', { name: 'Retirar pesos', exact: true }).last().click();
  await page.getByText('payout_pesos').first().waitFor();
  await page.getByText('payout_pesos').first().scrollIntoViewIfNeeded();
  await scene('retiro-pesos-hecho');
  await page.getByText('Tus operaciones').scrollIntoViewIfNeeded();
  await scene('ops');

  ops = await page.evaluate(() => {
    const raw = localStorage.getItem('halley.orchestrator');
    return raw ? (JSON.parse(raw).ops ?? []) : [];
  });
  console.log('OPS', ops.map((op) => `${op.flow}:${op.status}`).join(' | '));

  await page.goto(`${adminUrl}/orchestrator`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email').fill('operador@halley.demo');
  await page.getByLabel('Password').fill('demo-password');
  await scene('admin-login');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Orquestador' }).waitFor();
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  await scene('dashboard');
  await page.getByRole('link', { name: 'Orquestador' }).click();
  await page.getByRole('heading', { name: 'Orquestador' }).waitFor();
  await scene('cola');
  await page.getByRole('button', { name: 'Acreditar' }).click();
  await page.getByText('Acreditado en el ledger').waitFor();
  await scene('cierra');
} catch (err) {
  await page.screenshot({ path: `${outDir}/presentacion-error.png`, fullPage: true }).catch(() => undefined);
  console.error('FAILED', err);
  writeFileSync(`${outDir}/presentacion-scenes.json`, JSON.stringify(scenes, null, 2));
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) console.log('PARTIAL', await video.path());
  process.exit(1);
}

writeFileSync(`${outDir}/presentacion-scenes.json`, JSON.stringify(scenes, null, 2));
const video = page.video();
await context.close();
await browser.close();
const webm = await video.path();
console.log('WEBM', webm);

const filters = scenes.map((row, i) => `[${i + 1}:a]adelay=${Math.round(row.at * 1000)}:all=1[a${i}]`);
const mix = `${scenes.map((_, i) => `[a${i}]`).join('')}amix=inputs=${scenes.length}:duration=longest:dropout_transition=0:normalize=0[a]`;
const args = ['-y', '-i', webm];
for (const row of scenes) args.push('-i', row.file);
args.push(
  '-filter_complex', `${filters.join(';')};${mix}`,
  '-map', '0:v', '-map', '[a]',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
  '-movflags', '+faststart',
  `${outDir}/halley-presentacion-completa.mp4`,
);
await run('ffmpeg', args);
const duration = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${outDir}/halley-presentacion-completa.mp4`]);
const audio = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', `${outDir}/halley-presentacion-completa.mp4`]);
console.log('DURATION', duration);
console.log('AUDIO', audio);
console.log('SCENES', scenes.length);
