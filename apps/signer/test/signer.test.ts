import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { base58 } from '@scure/base';
import { utils as tronUtils } from 'tronweb';
import { encodeFunctionData, erc20Abi, parseTransaction, recoverTransactionAddress, type TransactionSerializedLegacy } from 'viem';
import { beforeEach, describe, expect, it } from 'vitest';
import { NETWORKS, validateAddress } from '@halley/shared';
import { signEvm } from '../src/evm';
import { KeyRing } from '../src/keys';
import { Policy, PolicyError, type Intent } from '../src/policy';
import { signSolana } from '../src/solana';
import { signTron } from '../src/tron';

// The public BIP-39 test phrase. Never fund these addresses.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const keys = new KeyRing(MNEMONIC);
const net = NETWORKS.mainnet;
let policy: Policy;
beforeEach(() => {
  policy = new Policy(keys, join(mkdtempSync(join(tmpdir(), 'halley-signer-')), 'journal.jsonl'));
});

const intent = (over: Partial<Intent> & Pick<Intent, 'chain' | 'asset' | 'amount'>): Intent => ({
  from: { role: 'outbound', index: 1 }, to: { kind: 'external', address: '' }, ref: 'test', ...over,
});
const denied = (fn: () => unknown, code: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PolicyError);
    expect((e as PolicyError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}`);
};

describe('derivation', () => {
  it('matches the well-known vectors for the standard paths', () => {
    // deposit index 0 is m/44'/coin'/0'/0/0 (and m/44'/501'/0'/0' on Solana): the paths every wallet uses.
    expect(keys.derive('bnb', 'deposit', 0).address).toBe('0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
    expect(keys.derive('tron', 'deposit', 0).address).toBe('TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH');
    expect(keys.derive('sol', 'deposit', 0).address).toBe('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
  });
  it('gives every role and index its own valid address', () => {
    const seen = new Set<string>();
    for (const chain of ['tron', 'sol', 'bnb'] as const) {
      for (const role of ['hot', 'deposit', 'outbound'] as const) {
        for (const index of [0, 1, 7]) {
          const a = keys.derive(chain, role, index).address;
          expect(validateAddress(chain, a)).toBe(true);
          seen.add(a);
        }
      }
    }
    expect(seen.size).toBe(27);
  });
  it('rejects an invalid phrase', () => {
    expect(() => new KeyRing('not a real phrase at all')).toThrow(/BIP-39/);
  });
});

describe('policy', () => {
  const ext = '0x55d398326f99059fF775485246999027B3197955';
  it('lets deposit keys pay only the hot wallet', () => {
    denied(() => policy.check(intent({ chain: 'bnb', asset: 'BNB', amount: '1', from: { role: 'deposit', index: 3 }, to: { kind: 'external', address: ext } })), 'DEPOSIT_KEY_SWEEP_ONLY');
    denied(() => policy.check(intent({ chain: 'bnb', asset: 'BNB', amount: '1', from: { role: 'deposit', index: 3 }, to: { kind: 'own', role: 'outbound', index: 1 } })), 'DEPOSIT_KEY_SWEEP_ONLY');
    expect(policy.check(intent({ chain: 'bnb', asset: 'BNB', amount: '1', from: { role: 'deposit', index: 3 }, to: { kind: 'own', role: 'hot', index: 0 } })).toAddress)
      .toBe(keys.derive('bnb', 'hot', 0).address);
  });
  it('never lets the hot wallet pay an outside address', () => {
    denied(() => policy.check(intent({ chain: 'bnb', asset: 'USDT', amount: '5', from: { role: 'hot', index: 0 }, to: { kind: 'external', address: ext } })), 'HOT_KEY_INTERNAL_ONLY');
    policy.check(intent({ chain: 'bnb', asset: 'USDT', amount: '999999', from: { role: 'hot', index: 0 }, to: { kind: 'own', role: 'outbound', index: 9 } }));
  });
  it('caps outbound sends per transaction and per rolling 24 h', () => {
    const send = (amount: string) => intent({ chain: 'bnb', asset: 'USDT', amount, to: { kind: 'external', address: ext } });
    denied(() => policy.check(send('1000.01')), 'PER_TX_CAP');
    for (let i = 0; i < 5; i++) {
      const { fromAddress, toAddress } = policy.check(send('1000'));
      policy.record(send('1000'), fromAddress, toAddress);
    }
    denied(() => policy.check(send('0.01')), 'DAILY_CAP');
    policy.check(intent({ chain: 'bnb', asset: 'BNB', amount: '1', to: { kind: 'external', address: ext } })); // other assets unaffected
  });
});

describe('BNB Chain signing', () => {
  const to = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
  const key = keys.derive('bnb', 'outbound', 1);
  const base = { nonce: 0, gas: '21000', gasPrice: '1000000000', value: '0', data: '0x' };

  it('signs a native transfer that matches the intent, pinned to chain 56', async () => {
    const i = intent({ chain: 'bnb', asset: 'BNB', amount: '0.5' });
    const { rawTransaction } = await signEvm(net.bnb, key.privateKey, i, to, { ...base, to, value: '500000000000000000' });
    const parsed = parseTransaction(rawTransaction);
    expect(parsed).toMatchObject({ chainId: 56, to: to.toLowerCase(), value: 500000000000000000n });
    expect(await recoverTransactionAddress({ serializedTransaction: rawTransaction as TransactionSerializedLegacy })).toBe(key.address);
  });
  it('signs a USDT transfer using the chain’s 18 decimals', async () => {
    const i = intent({ chain: 'bnb', asset: 'USDT', amount: '12.5' });
    const data = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, 12_500000000000000000n] });
    const tx = { ...base, gas: '90000', to: net.bnb.tokens.USDT!.contract, data };
    expect((await signEvm(net.bnb, key.privateKey, i, to, tx)).rawTransaction).toMatch(/^0x/);
    // Same calldata with 6-decimal units would send a dust amount — the signer must notice.
    const wrong = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, 12_500000n] });
    await expect(signEvm(net.bnb, key.privateKey, i, to, { ...tx, data: wrong })).rejects.toMatchObject({ code: 'TX_MISMATCH' });
  });
  it('refuses a different recipient, a different contract, approvals and fee drains', async () => {
    const i = intent({ chain: 'bnb', asset: 'USDT', amount: '1' });
    const evil = '0x000000000000000000000000000000000000dEaD';
    const good = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, 10n ** 18n] });
    const tx = { ...base, gas: '90000', to: net.bnb.tokens.USDT!.contract, data: good };
    const bad = (t: typeof tx) => expect(signEvm(net.bnb, key.privateKey, i, to, t)).rejects.toBeInstanceOf(PolicyError);
    await bad({ ...tx, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [evil, 10n ** 18n] }) });
    await bad({ ...tx, to: evil });
    await bad({ ...tx, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [evil, 2n ** 255n] }) });
    await bad({ ...tx, value: '1' });
    await bad({ ...tx, gasPrice: '900000000000' });
    await bad({ ...tx, gas: '9000000' });
  });
});

describe('Tron signing', () => {
  const key = keys.derive('tron', 'outbound', 1);
  const to = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
  const hex41 = (a: string) => Buffer.from(base58.decode(a).slice(0, 21)).toString('hex');

  function build(contract: object, feeLimit?: number) {
    const raw_data = {
      contract: [contract], ref_block_bytes: '0a1b', ref_block_hash: '0011223344556677', expiration: 1_800_000_060_000,
      timestamp: 1_800_000_000_000, ...(feeLimit ? { fee_limit: feeLimit } : {}),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pb = tronUtils.transaction.txJsonToPb({ raw_data } as any);
    return { visible: false, txID: tronUtils.transaction.txPbToTxID(pb).replace(/^0x/, ''), raw_data, raw_data_hex: tronUtils.transaction.txPbToRawDataHex(pb).replace(/^0x/, '') };
  }
  const trx = (toAddr: string, amount: number) => build({
    type: 'TransferContract',
    parameter: { type_url: 'type.googleapis.com/protocol.TransferContract', value: { owner_address: hex41(key.address), to_address: hex41(toAddr), amount } },
  });
  const usdt = (toAddr: string, units: bigint, contractAddr = net.tron.tokens.USDT!.contract) => build({
    type: 'TriggerSmartContract',
    parameter: {
      type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
      value: {
        owner_address: hex41(key.address), contract_address: hex41(contractAddr),
        data: 'a9059cbb' + hex41(toAddr).slice(2).padStart(64, '0') + units.toString(16).padStart(64, '0'),
      },
    },
  }, 30_000_000);

  it('signs a TRX transfer and the signature recovers to the sending address', () => {
    const tx = trx(to, 2_500_000);
    const { signature } = signTron(net.tron, key.privateKey, intent({ chain: 'tron', asset: 'TRX', amount: '2.5' }), key.address, to, tx);
    expect(signature).toMatch(/^[0-9a-f]{130}$/);
    expect(tronUtils.crypto.ecRecover(tx.txID, signature).toLowerCase()).toBe(hex41(key.address));
  });
  it('signs a TRC-20 USDT transfer', () => {
    const tx = usdt(to, 40_000000n);
    expect(signTron(net.tron, key.privateKey, intent({ chain: 'tron', asset: 'USDT', amount: '40' }), key.address, to, tx).signature).toHaveLength(130);
  });
  it('refuses mismatched amounts, recipients, contracts, fees and tampered bytes', () => {
    const i = intent({ chain: 'tron', asset: 'USDT', amount: '40' });
    const evil = keys.derive('tron', 'deposit', 99).address;
    denied(() => signTron(net.tron, key.privateKey, i, key.address, to, usdt(to, 41_000000n)), 'TX_MISMATCH');
    denied(() => signTron(net.tron, key.privateKey, i, key.address, to, usdt(evil, 40_000000n)), 'TX_MISMATCH');
    denied(() => signTron(net.tron, key.privateKey, i, key.address, to, usdt(to, 40_000000n, evil)), 'TX_MISMATCH');
    denied(() => signTron(net.tron, key.privateKey, i, key.address, to, { ...usdt(to, 40_000000n), raw_data: { ...usdt(to, 40_000000n).raw_data, fee_limit: 900_000_000 } }), 'TX_INCONSISTENT');
    // JSON says one thing, the bytes that would actually be signed say another.
    const honest = usdt(to, 40_000000n);
    const lying = { ...honest, txID: usdt(evil, 40_000000n).txID, raw_data_hex: usdt(evil, 40_000000n).raw_data_hex };
    denied(() => signTron(net.tron, key.privateKey, i, key.address, to, lying), 'TX_INCONSISTENT');
  });
});

describe('Solana signing', () => {
  const key = keys.derive('sol', 'outbound', 1);
  const hot = keys.derive('sol', 'hot', 0).address;
  const from = new PublicKey(key.address);
  const to = new PublicKey('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
  const mint = new PublicKey(net.sol.tokens.USDT!.contract);
  const message = (...ixs: Parameters<Transaction['add']>) => {
    const tx = new Transaction({ feePayer: from, recentBlockhash: '11111111111111111111111111111111' }).add(...ixs);
    return tx.compileMessage().serialize().toString('base64');
  };
  const sign = (i: Intent, msg: string, toAddr = to.toBase58()) => signSolana(net.sol, key.privateKey, i, key.address, toAddr, hot, msg);

  it('signs a SOL transfer', () => {
    const msg = message(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1_500_000_000 }));
    expect(Buffer.from(sign(intent({ chain: 'sol', asset: 'SOL', amount: '1.5' }), msg).signature, 'base64')).toHaveLength(64);
  });
  it('signs a USDT send that creates the recipient’s token account and returns rent to the hot wallet', () => {
    const src = getAssociatedTokenAddressSync(mint, from);
    const dst = getAssociatedTokenAddressSync(mint, to, true);
    const msg = message(
      createAssociatedTokenAccountIdempotentInstruction(from, dst, to, mint),
      createTransferCheckedInstruction(src, mint, dst, from, 25_000000n, 6),
      createCloseAccountInstruction(src, new PublicKey(hot), from),
    );
    expect(sign(intent({ chain: 'sol', asset: 'USDT', amount: '25' }), msg).signature).toBeTruthy();
  });
  it('refuses extra transfers, foreign rent destinations, wrong amounts and unknown programs', () => {
    const i = intent({ chain: 'sol', asset: 'SOL', amount: '1' });
    const evil = new PublicKey(keys.derive('sol', 'deposit', 42).address);
    const pay = (dest: PublicKey, lamports: number) => SystemProgram.transfer({ fromPubkey: from, toPubkey: dest, lamports });
    denied(() => sign(i, message(pay(to, 1_000_000_000), pay(evil, 1))), 'TX_MISMATCH');
    denied(() => sign(i, message(pay(to, 1_000_000_001))), 'TX_MISMATCH');
    denied(() => sign(i, message(pay(to, 1_000_000_000), SystemProgram.assign({ accountPubkey: from, programId: evil }))), 'TX_NOT_ALLOWED');

    const t = intent({ chain: 'sol', asset: 'USDT', amount: '25' });
    const src = getAssociatedTokenAddressSync(mint, from);
    const dst = getAssociatedTokenAddressSync(mint, to, true);
    const transfer = createTransferCheckedInstruction(src, mint, dst, from, 25_000000n, 6);
    denied(() => sign(t, message(transfer, createCloseAccountInstruction(src, evil, from))), 'TX_NOT_ALLOWED');
    denied(() => sign(t, message(transfer, pay(to, 5000))), 'TX_MISMATCH'); // SOL may only ride along to our own addresses
    denied(() => sign(t, message(createTransferCheckedInstruction(src, mint, getAssociatedTokenAddressSync(mint, evil, true), from, 25_000000n, 6))), 'TX_MISMATCH');
  });
  it('requires the requested key to be the fee payer and sole signer', () => {
    const other = new PublicKey(hot);
    const tx = new Transaction({ feePayer: other, recentBlockhash: '11111111111111111111111111111111' })
      .add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1_000_000_000 }));
    denied(() => sign(intent({ chain: 'sol', asset: 'SOL', amount: '1' }), tx.compileMessage().serialize().toString('base64')), 'TX_MISMATCH');
  });
});
