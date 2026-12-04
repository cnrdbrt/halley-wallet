// Solana. The signer decompiles the message and walks every instruction: only a short allow-list
// of programs may appear, exactly the value described by the intent may move, the requested key
// must be the sole signer and fee payer, and rent can only be reclaimed to the hot wallet.
import { ed25519 } from '@noble/curves/ed25519';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, decodeCloseAccountInstruction, decodeTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { ComputeBudgetProgram, Message, PublicKey, SystemInstruction, SystemProgram, Transaction } from '@solana/web3.js';
import { z } from 'zod';
import { D, toMinorUnits, type NetworkInfo, onChainDecimals } from '@halley/shared';
import { GAS_TOPUP_CAP, deny, type Intent } from './policy';

export const solanaTxSchema = z.object({ message: z.string().min(1).max(4000) });

export function signSolana(
  net: NetworkInfo, privateKey: Uint8Array, intent: Intent, fromAddress: string, toAddress: string, hotAddress: string, messageB64: string,
): { signature: string } {
  const bytes = Buffer.from(messageB64, 'base64');
  const message = Message.from(bytes);
  const from = new PublicKey(fromAddress);
  const to = new PublicKey(toAddress);
  if (message.header.numRequiredSignatures !== 1 || !message.accountKeys[0].equals(from)) {
    deny('TX_MISMATCH', 'The requested key must be the only signer and the fee payer');
  }

  const isNative = intent.asset === net.native.symbol;
  const token = isNative ? null : (net.tokens[intent.asset] ?? deny('ASSET_NOT_CONFIGURED', `${intent.asset} is not configured on ${net.label}`));
  const mint = token ? new PublicKey(token.contract) : null;
  const units = toMinorUnits(intent.amount, onChainDecimals(net, intent.asset));
  const gasCap = toMinorUnits(GAS_TOPUP_CAP.sol, net.native.decimals);

  let valueMoves = 0;
  for (const ix of Transaction.populate(message).instructions) {
    if (ix.programId.equals(ComputeBudgetProgram.programId)) continue;

    if (ix.programId.equals(SystemProgram.programId)) {
      if (SystemInstruction.decodeInstructionType(ix) !== 'Transfer') deny('TX_NOT_ALLOWED', 'Only plain SOL transfers are allowed');
      const t = SystemInstruction.decodeTransfer(ix);
      if (!t.fromPubkey.equals(from) || !t.toPubkey.equals(to)) deny('TX_MISMATCH', 'SOL transfer does not match the intent');
      if (isNative) {
        if (t.lamports !== units) deny('TX_MISMATCH', 'SOL amount does not match the intent');
        valueMoves++;
      } else if (t.lamports > gasCap || intent.to.kind !== 'own') {
        // Alongside a token transfer, SOL may only ride along as a small gas top-up to our own address.
        deny('TX_MISMATCH', `Gas top-up over ${D(GAS_TOPUP_CAP.sol).toFixed()} SOL or to a foreign address`);
      }
      continue;
    }

    if (ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)) {
      // Create / CreateIdempotent: keys = [payer, ata, owner, mint, system, token]
      const [payer, ata, owner, ixMint] = ix.keys.map((k) => k.pubkey);
      const okData = ix.data.length === 0 || (ix.data.length === 1 && ix.data[0] <= 1);
      if (!mint || !okData || !payer.equals(from) || !ixMint.equals(mint) || !(owner.equals(to) || owner.equals(from))
        || !ata.equals(getAssociatedTokenAddressSync(mint, owner, true))) deny('TX_NOT_ALLOWED', 'Unexpected token-account creation');
      continue;
    }

    if (ix.programId.equals(TOKEN_PROGRAM_ID)) {
      if (!mint) { deny('TX_NOT_ALLOWED', 'Token instruction in a native transfer'); continue; }
      const kind = ix.data[0];
      if (kind === 12) { // TransferChecked
        const t = decodeTransferCheckedInstruction(ix);
        const ok = t.keys.owner.pubkey.equals(from) && t.keys.mint.pubkey.equals(mint)
          && t.keys.source.pubkey.equals(getAssociatedTokenAddressSync(mint, from, true))
          && t.keys.destination.pubkey.equals(getAssociatedTokenAddressSync(mint, to, true))
          && t.data.amount === units && t.data.decimals === token!.decimals;
        if (!ok) deny('TX_MISMATCH', 'Token transfer does not match the intent');
        valueMoves++;
      } else if (kind === 9) { // CloseAccount — reclaim rent, only ever to the hot wallet
        const c = decodeCloseAccountInstruction(ix);
        const ok = c.keys.authority.pubkey.equals(from) && c.keys.account.pubkey.equals(getAssociatedTokenAddressSync(mint, from, true))
          && c.keys.destination.pubkey.equals(new PublicKey(hotAddress));
        if (!ok) deny('TX_NOT_ALLOWED', 'Token accounts may only be closed back to the hot wallet');
      } else {
        deny('TX_NOT_ALLOWED', 'Unsupported token instruction');
      }
      continue;
    }
    deny('TX_NOT_ALLOWED', `Program ${ix.programId.toBase58()} is not on the allow-list`);
  }
  if (valueMoves !== 1) deny('TX_MISMATCH', 'Expected exactly one transfer of the intended asset');

  return { signature: Buffer.from(ed25519.sign(bytes, privateKey)).toString('base64') };
}
