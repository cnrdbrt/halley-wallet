// Builds a clean archive of the repo to hand to someone else:
//
//     corepack pnpm package        →  ../halley-YYYYMMDD-HHMM.zip
//
// It ships source only. Everything that is machine-specific or secret stays behind: node_modules,
// build output, every .env file, the signer's key file and journal. The allow-list of env files
// below contains examples and non-secret URLs only.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.turbo', '.git', '.secrets', '.data', 'test-results', 'playwright-report', '.claude']);
const ENV_ALLOWED = new Set(['.env.example', '.env.http', '.env.development', '.env.prod.example']);
const SKIP_EXT = ['.zip', '.tar.gz', '.tsbuildinfo', '.log'];

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full);
      continue;
    }
    if (name.startsWith('.env') && !ENV_ALLOWED.has(name)) continue;
    if (SKIP_EXT.some((e) => name.endsWith(e))) continue;
    files.push(relative(root, full).split(sep).join('/'));
  }
})(root);

// Belt and braces: refuse to ship anything that looks like key material, whatever it is called.
const suspicious = files.filter((f) => /mnemonic|\.pem$|\.key$|id_rsa|secret/i.test(f) && !/\.(ts|tsx|md)$/.test(f));
if (suspicious.length) {
  console.error('Refusing to package — these look like secrets:\n  ' + suspicious.join('\n  '));
  process.exit(1);
}

const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
const listName = '.package-files.txt';
writeFileSync(join(root, listName), files.join('\n'));

// Windows ships bsdtar in System32 (it writes real .zip files). Call it by full path: inside Git Bash,
// plain `tar` is GNU tar, which cannot write zip and reads "C:" as a remote host. Paths are kept
// relative to the repo root for the same reason.
const winTar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : null;
const attempts = [
  { bin: winTar && existsSync(winTar) ? winTar : 'tar', name: `halley-${stamp}.zip`, args: (o) => ['-a', '-c', '-f', o, '-T', listName] },
  { bin: 'tar', name: `halley-${stamp}.tar.gz`, args: (o) => ['--force-local', '-c', '-z', '-f', o, '-T', listName] },
  { bin: 'tar', name: `halley-${stamp}.tar.gz`, args: (o) => ['-c', '-z', '-f', o, '-T', listName] },
];
let out;
try {
  for (const a of attempts) {
    const target = resolve(root, '..', a.name);
    if (existsSync(target)) rmSync(target);
    try {
      execFileSync(a.bin, a.args(`../${a.name}`), { cwd: root, stdio: ['ignore', 'ignore', 'ignore'] });
      // GNU tar happily writes a tarball into a file called .zip — make sure a zip really is a zip.
      if (!a.name.endsWith('.zip') || readFileSync(target).subarray(0, 2).toString() === 'PK') { out = target; break; }
      rmSync(target);
    } catch { /* try the next way */ }
  }
} finally {
  rmSync(join(root, listName), { force: true });
}
if (!out) {
  console.error('Could not find a working `tar`. Zip the folder by hand, leaving out node_modules, dist, .env* and apps/signer/.secrets.');
  process.exit(1);
}
const mb = (statSync(out).size / 1024 / 1024).toFixed(1);
console.log(`${files.length} files → ${out} (${mb} MB)`);
console.log('Left out: node_modules, build output, all .env files, signer keys. Your colleague starts from QUICKSTART.md.');
