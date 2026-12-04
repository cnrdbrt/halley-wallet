// BNB Chain (EVM). The signer rebuilds the transaction from plain fields, checks it against the
// intent, pins the chain id and caps the fee, then signs. It never signs opaque bytes.
import { z } from 'zod';
import { decodeFunctionData, erc20Abi, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { toMinorUnits, type NetworkInfo, onChainDecimals } from '@halley/shared';
import { deny, type Intent } from './policy';

export const evmTxSchema = z.object({
  nonce: z.number().int().min(0),
  gas: z.string().regex(/^\d+$/),
  gasPrice: z.string().regex(/^\d+$/),
  to: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  value: z.string().regex(/^\d+$/),
  data: z.string().regex(/^0x([0-9a-fA-F]{2})*$/),
});
export type EvmTx = z.infer<typeof evmTxSchema>;

const MAX_GAS = 150_000n;
const MAX_GAS_PRICE = 20_000_000_000n; // 20 gwei — BSC normally sits at 0.05–3 gwei
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function signEvm(net: NetworkInfo, privateKey: Uint8Array, intent: Intent, toAddress: string, tx: EvmTx): Promise<{ rawTransaction: Hex }> {
  if (BigInt(tx.gas) > MAX_GAS) deny('FEE_TOO_HIGH', 'Gas limit over the signer cap');
  if (BigInt(tx.gasPrice) > MAX_GAS_PRICE) deny('FEE_TOO_HIGH', 'Gas price over the signer cap');
  const units = toMinorUnits(intent.amount, onChainDecimals(net, intent.asset));

  if (intent.asset === net.native.symbol) {
    if (tx.data !== '0x') deny('TX_MISMATCH', 'Native transfers carry no calldata');
    if (!same(tx.to, toAddress) || BigInt(tx.value) !== units) deny('TX_MISMATCH', 'Transaction does not match the intent');
  } else {
    const token = net.tokens[intent.asset] ?? deny('ASSET_NOT_CONFIGURED', `${intent.asset} is not configured on ${net.label}`);
    if (!same(tx.to, token.contract) || BigInt(tx.value) !== 0n) deny('TX_MISMATCH', 'Token transfers must call the configured contract with no value');
    const call = decodeFunctionData({ abi: erc20Abi, data: tx.data as Hex });
    if (call.functionName !== 'transfer' || !same(call.args[0], toAddress) || call.args[1] !== units) deny('TX_MISMATCH', 'Calldata does not match the intent');
  }

  const account = privateKeyToAccount(('0x' + Buffer.from(privateKey).toString('hex')) as Hex);
  const rawTransaction = await account.signTransaction({
    type: 'legacy', chainId: net.chainId!, nonce: tx.nonce, gas: BigInt(tx.gas), gasPrice: BigInt(tx.gasPrice),
    to: tx.to as Hex, value: BigInt(tx.value), data: tx.data as Hex,
  });
  return { rawTransaction };
}
