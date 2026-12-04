// Live smoke test of the real chain adapters + signer on TESTNETS.
//
//   ENV_FILE=.env.testnet corepack pnpm --filter @halley/api chain:check            # read-only
//   ENV_FILE=.env.testnet corepack pnpm --filter @halley/api chain:check -- --send  # + Solana devnet round trip
//
// Read-only mode derives addresses, reads balances, prices gas and scans for deposits on all three
// chains. --send asks the Solana devnet faucet for 1 SOL and runs the full withdrawal path:
// hot → one-time address → recipient → leftover reclaimed, every leg signed by apps/signer.
import { Keypair } from '@solana/web3.js';
import { D } from '@halley/shared';
import type { ChainAdapter, KeyRef } from '../src/chains/chain-adapter';
import { ChainsService } from '../src/chains/chains.service';
import { SignerClient } from '../src/chains/signer.client';
import { loadConfig } from '../src/config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitConfirmed(adapter: ChainAdapter, txid: string, label: string) {
  for (let i = 0; i < 60; i++) {
    const s = await adapter.txStatus(txid);
    if (s === 'confirmed') return console.log(`    ${label}: confirmed  ${adapter.explorerTx(txid)}`);
    if (s === 'failed') throw new Error(`${label} failed on-chain: ${txid}`);
    await sleep(3000);
  }
  throw new Error(`${label} still pending after 3 minutes: ${txid}`);
}

async function main() {
  const config = loadConfig();
  if (config.MODE !== 'testnet') throw new Error('chain:check only runs with MODE=testnet');
  const signer = new SignerClient(config);
  const health = await signer.health();
  if (!health.ok) throw new Error(`Signer not reachable at ${config.SIGNER_URL} — start it with: corepack pnpm dev:signer`);
  console.log(`Signer ok (mode ${health.mode})\n`);
  const chains = new ChainsService(config, signer);

  for (const adapter of chains.all()) {
    console.log(`${adapter.net!.label}`);
    try {
      const hot = await adapter.derive('hot', 0);
      const deposit = await adapter.derive('deposit', 1);
      console.log(`  hot wallet      ${hot}`);
      console.log(`  deposit #1      ${deposit}   valid=${adapter.validateAddress(deposit)}`);
      for (const asset of ['USDT', 'TRX', 'SOL', 'BNB'] as const) {
        if (!adapter.supports(asset)) continue;
        console.log(`  hot ${asset.padEnd(4)}        ${await adapter.getBalance(hot, asset)}   (gas to send once: ${await adapter.gasFor(asset)} ${adapter.net!.native.symbol})`);
      }
      const scan = await adapter.scanDeposits(deposit, null, hot);
      console.log(`  deposit scan    ${scan.events.length} event(s), cursor ${scan.cursor}`);
    } catch (e) {
      console.log(`  FAILED: ${(e as Error).message}`);
    }
    console.log('');
  }

  if (!process.argv.includes('--send')) return;
  const sol = chains.get('sol');
  const hot: KeyRef = { role: 'hot', index: 0, address: await sol.derive('hot', 0) };
  console.log('Solana devnet round trip');
  if (D(await sol.getBalance(hot.address, 'SOL')).lt('0.1')) {
    console.log('  asking the devnet faucet for 1 SOL…');
    const res = await fetch(config.networks!.sol.rpcUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [hot.address, 1_000_000_000] }),
    });
    const body = (await res.json()) as { result?: string; error?: { message: string } };
    if (!body.result) throw new Error(`Faucet said no (${body.error?.message ?? res.status}). Fund ${hot.address} at https://faucet.solana.com and re-run.`);
    await waitConfirmed(sol, body.result, 'airdrop');
  }

  const index = 900_000 + Math.floor(Math.random() * 90_000); // far away from indexes the app hands out
  const out: KeyRef = { role: 'outbound', index, address: await sol.derive('outbound', index) };
  const recipient = Keypair.generate().publicKey.toBase58();
  const amount = '0.01';
  const funding = D(amount).plus(await sol.gasFor('SOL')).toFixed();

  const fund = await sol.prepareTransfer({ from: hot, to: { kind: 'own', ...out }, asset: 'SOL', amount: funding, ref: 'chain-check' });
  await fund.broadcast();
  await waitConfirmed(sol, fund.txid, `hot → one-time ${funding} SOL`);

  const send = await sol.prepareTransfer({ from: out, to: { kind: 'external', address: recipient }, asset: 'SOL', amount, ref: 'chain-check' });
  await send.broadcast();
  await waitConfirmed(sol, send.txid, `one-time → recipient ${amount} SOL`);
  console.log(`    recipient now holds ${await sol.getBalance(recipient, 'SOL')} SOL`);

  const reclaim = await sol.prepareReclaim(out, hot, 'chain-check');
  if (reclaim) {
    await reclaim.broadcast();
    await waitConfirmed(sol, reclaim.txid, 'leftover → hot');
  }
  console.log(`    one-time address left with ${await sol.getBalance(out.address, 'SOL')} SOL`);

  // The signer must refuse to let the hot wallet pay a stranger, whatever the API asks for.
  try {
    await sol.prepareTransfer({ from: hot, to: { kind: 'external', address: recipient }, asset: 'SOL', amount: '0.001', ref: 'chain-check-evil' });
    throw new Error('SIGNER DID NOT REFUSE a hot → external transfer');
  } catch (e) {
    if ((e as Error).message.startsWith('SIGNER DID NOT')) throw e;
    console.log(`    hot → external correctly refused: ${(e as Error).message}`);
  }
}

main().catch((e) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
