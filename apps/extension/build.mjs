// MV3 wrapper around the web build (HALLEY-SPEC §7.4): same bundle, hash routing, no service worker.
// Output: apps/extension/dist — load it via chrome://extensions → "Load unpacked".
import { execSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../web');

execSync('corepack pnpm exec vite build', {
  cwd: web,
  stdio: 'inherit',
  env: { ...process.env, VITE_TARGET: 'extension' },
});
copyFileSync(resolve(here, 'manifest.json'), resolve(here, 'dist/manifest.json'));
console.log('Extension ready in apps/extension/dist');
