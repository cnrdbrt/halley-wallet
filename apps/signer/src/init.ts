// One-time key setup for dev/testnet: writes a fresh 24-word phrase to the key file and prints
// ONLY the public hot-wallet addresses. The phrase itself is never printed. Back the file up offline.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { KeyRing } from './keys';

const file = resolve(process.cwd(), process.env.SIGNER_MNEMONIC_FILE ?? './.secrets/mnemonic.txt');
if (existsSync(file)) {
  console.error(`Refusing to overwrite ${file}. Move it away first if you really want new keys — funds on the old addresses stay with the old keys.`);
  process.exit(1);
}
mkdirSync(dirname(file), { recursive: true });
const mnemonic = generateMnemonic(wordlist, 256);
writeFileSync(file, mnemonic + '\n', { mode: 0o600, flag: 'wx' });

const keys = new KeyRing(mnemonic);
console.log(`Key file written: ${file}`);
console.log('Back it up offline. Anyone with this file controls every Halley address.\n');
console.log('Hot wallets to fund (use a separate key file for testnet and for mainnet):');
for (const chain of ['tron', 'sol', 'bnb'] as const) console.log(`  ${chain.padEnd(5)} ${keys.derive(chain, 'hot', 0).address}`);
