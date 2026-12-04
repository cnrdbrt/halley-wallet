// Key derivation. The mnemonic is read once from a file the operator creates with `pnpm init`
// (never from an env var, never logged). Production replaces this module with KMS/HSM-held roots
// (HALLEY-SPEC §6.6) — everything above it only ever sees `derive()` and `sign*()`.
import { ed25519 } from '@noble/curves/ed25519';
import { secp256k1 } from '@noble/curves/secp256k1';
import { hmac } from '@noble/hashes/hmac';
import { keccak_256 } from '@noble/hashes/sha3';
import { sha512 } from '@noble/hashes/sha512';
import { base58 } from '@scure/base';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { derivationPath, toEip55, tronAddressFromHash, type ChainId, type KeyRole } from '@halley/shared';

export interface DerivedKey {
  path: string;
  address: string;
  privateKey: Uint8Array;
}

const enc = new TextEncoder();

/** SLIP-0010 for ed25519: hardened-only HMAC-SHA512 chain. */
function slip10Ed25519(seed: Uint8Array, path: string): Uint8Array {
  let I = hmac(sha512, enc.encode('ed25519 seed'), seed);
  for (const seg of path.split('/').slice(1)) {
    if (!seg.endsWith("'")) throw new Error('ed25519 derivation supports hardened segments only');
    const index = (Number(seg.slice(0, -1)) | 0x80000000) >>> 0;
    const data = new Uint8Array(37);
    data.set(I.slice(0, 32), 1);
    new DataView(data.buffer).setUint32(33, index, false);
    I = hmac(sha512, I.slice(32), data);
  }
  return I.slice(0, 32);
}

const ethStyleHash = (priv: Uint8Array) => keccak_256(secp256k1.getPublicKey(priv, false).slice(1)).slice(12);

export class KeyRing {
  private readonly seed: Uint8Array;
  private readonly root: HDKey;

  constructor(mnemonic: string) {
    const words = mnemonic.trim().split(/\s+/).join(' ');
    if (!validateMnemonic(words, wordlist)) throw new Error('Signer mnemonic is not a valid BIP-39 phrase');
    this.seed = mnemonicToSeedSync(words);
    this.root = HDKey.fromMasterSeed(this.seed);
  }

  derive(chain: ChainId, role: KeyRole, index: number): DerivedKey {
    if (!Number.isInteger(index) || index < 0 || index >= 0x80000000) throw new Error('Bad key index');
    const path = derivationPath(chain, role, index);
    if (chain === 'sol') {
      const privateKey = slip10Ed25519(this.seed, path);
      return { path, privateKey, address: base58.encode(ed25519.getPublicKey(privateKey)) };
    }
    const privateKey = this.root.derive(path).privateKey;
    if (!privateKey) throw new Error('Derivation failed');
    const hash = ethStyleHash(privateKey);
    const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
    return { path, privateKey, address: chain === 'tron' ? tronAddressFromHash(hash) : toEip55('0x' + hex) };
  }
}
