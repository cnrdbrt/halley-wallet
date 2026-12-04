// Presentation only. Opens Halley from Inicio and walks Cobrar, Depositar,
// Cambiar and the two retiros. It does not submit any operational flow.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('/tmp/pw/node_modules/playwright-core');

const base = process.env.WALLET_URL ?? 'http://127.0.0.1:5173';
const outDir = '/opt/cursor/artifacts';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 800 } },
});
const page = await context.newPage();
const pause = (ms) => page.waitForTimeout(ms);

await page.goto(base, { waitUntil: 'networkidle' });
await pause(800);
await page.getByRole('button', { name: 'Creá tu cuenta' }).click();
await pause(600);
await page.getByRole('button', { name: '••• Contraseña' }).click();
await pause(400);
await page.getByLabel('Usuario').fill('presentacion');
await page.getByLabel('Contraseña', { exact: true }).fill('correct horse');
await page.getByLabel('Repetí la contraseña').fill('correct horse');
await page.getByRole('button', { name: 'Continuar' }).click();
await page.getByRole('checkbox').check();
await pause(500);
await page.getByRole('button', { name: 'Abrí mi billetera' }).click();
await page.getByRole('heading', { name: /Hola/ }).waitFor();
await pause(2200);

await page.getByRole('button', { name: /Cobrá, depositá y retirá/ }).click();
await page.getByRole('heading', { name: 'Cuenta' }).waitFor();
await pause(2200);

for (const name of ['Depositar', 'Cambiar', 'Retirar USDT', 'Retirar pesos', 'Cobrar']) {
  await page.getByRole('button', { name, exact: true }).click();
  await pause(1600);
}

await page.getByRole('button', { name: 'Back' }).click();
await page.getByRole('heading', { name: /Hola/ }).waitFor();
await pause(1800);

const video = page.video();
await context.close();
await browser.close();
const path = await video.path();
console.log(path);
