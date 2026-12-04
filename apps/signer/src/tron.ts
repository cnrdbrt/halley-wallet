// Tron. TronGrid builds the transaction; the signer proves the JSON it was shown really is what
// the raw bytes say (txCheck rebuilds the protobuf and compares txID), checks it against the
// intent, caps fee_limit, then signs the txID.
import { secp256k1 } from '@noble/curves/secp256k1';
import { base58 } from '@scure/base';
import { utils as tronUtils } from 'tronweb';
import { z } from 'zod';
import { toMinorUnits, type NetworkInfo, onChainDecimals } from '@halley/shared';
import { deny, type Intent } from './policy';

export const tronTxSchema = z.object({
  txID: z.string().regex(/^[0-9a-f]{64}$/),
  raw_data_hex: z.string().regex(/^[0-9a-f]+$/),
  raw_data: z.object({ contract: z.array(z.any()).length(1), fee_limit: z.number().optional() }).passthrough(),
}).passthrough();
export type TronTx = z.infer<typeof tronTxSchema>;

const MAX_FEE_LIMIT = 100_000_000; // 100 TRX
const toHex41 = (b58: string) => Buffer.from(base58.decode(b58).slice(0, 21)).toString('hex');

export function signTron(net: NetworkInfo, privateKey: Uint8Array, intent: Intent, fromAddress: string, toAddress: string, tx: TronTx): { signature: string } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!tronUtils.transaction.txCheck(tx as any)) deny('TX_INCONSISTENT', 'Transaction JSON does not match its raw bytes');
  if ((tx.raw_data.fee_limit ?? 0) > MAX_FEE_LIMIT) deny('FEE_TOO_HIGH', 'fee_limit over the signer cap');

  const contract = tx.raw_data.contract[0] as { type: string; parameter: { value: Record<string, unknown> } };
  const v = contract.parameter.value;
  const units = toMinorUnits(intent.amount, onChainDecimals(net, intent.asset));
  if (v.owner_address !== toHex41(fromAddress)) deny('TX_MISMATCH', 'Transaction is not from the requested key');

  if (intent.asset === net.native.symbol) {
    if (contract.type !== 'TransferContract') deny('TX_MISMATCH', 'Expected a TRX transfer');
    if (v.to_address !== toHex41(toAddress) || BigInt(v.amount as number) !== units) deny('TX_MISMATCH', 'Transaction does not match the intent');
  } else {
    const token = net.tokens[intent.asset] ?? deny('ASSET_NOT_CONFIGURED', `${intent.asset} is not configured on ${net.label}`);
    if (contract.type !== 'TriggerSmartContract') deny('TX_MISMATCH', 'Expected a TRC-20 transfer');
    if (v.contract_address !== toHex41(token.contract) || v.call_value) deny('TX_MISMATCH', 'Wrong contract or unexpected call value');
    const data = String(v.data ?? '');
    const wantTo = toHex41(toAddress).slice(2); // 20-byte address without the 0x41 prefix
    const ok = data.length === 8 + 128 && data.startsWith('a9059cbb')
      && data.slice(8, 72).endsWith(wantTo) && /^0{22}(00|41)$/.test(data.slice(8, 32))
      && BigInt('0x' + data.slice(72)) === units;
    if (!ok) deny('TX_MISMATCH', 'Calldata does not match the intent');
  }

  const sig = secp256k1.sign(tx.txID, privateKey, { lowS: true });
  return { signature: sig.toCompactHex() + (sig.recovery + 27).toString(16).padStart(2, '0') };
}
