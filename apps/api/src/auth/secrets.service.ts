import { Inject, Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { generateRecoveryCode, normalizeRecoveryCode } from '@halley/shared';
import { hmacHex, open, seal } from '../common/crypto';
import { CONFIG, type Config } from '../config';

// Argon2id, m = 64 MB, t = 3, p = 1 (HALLEY-SPEC §6.7). @node-rs/argon2 defaults to Argon2id.
const ARGON = { memoryCost: 65_536, timeCost: 3, parallelism: 1 };

@Injectable()
export class SecretsService {
  private readonly dataKey: Buffer;
  private dummy?: Promise<string>;

  constructor(@Inject(CONFIG) config: Config) {
    this.dataKey = Buffer.from(config.DATA_KEY_HEX, 'hex');
  }

  hash = (secret: string) => hash(secret.normalize('NFKC'), ARGON);

  /** Always does a full verification — even for unknown users — so timing doesn't reveal who exists. */
  async verify(stored: string | null | undefined, secret: string): Promise<boolean> {
    this.dummy ??= this.hash('halley-dummy-secret');
    const ok = await verify(stored ?? (await this.dummy), secret.normalize('NFKC')).catch(() => false);
    return ok && !!stored;
  }

  async newRecoveryCode() {
    const code = generateRecoveryCode();
    const normalized = normalizeRecoveryCode(code);
    return { code, recoveryCodeHash: await this.hash(normalized), recoveryLookup: this.recoveryLookup(normalized) };
  }

  recoveryLookup = (normalizedCode: string) => hmacHex(this.dataKey, 'recovery:' + normalizedCode);

  seal = (plaintext: string) => seal(this.dataKey, plaintext);
  open = (sealed: Uint8Array) => open(this.dataKey, sealed);
}
