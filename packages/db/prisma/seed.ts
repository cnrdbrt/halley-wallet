// Dev seed — HALLEY-SPEC Appendix B. Idempotent: safe to run repeatedly.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ASSETS = [
  { symbol: 'USDT', name: 'Tether USD', decimals: 6, kind: 'CRYPTO' as const, priceSource: 'median:binance,coinbase,kraken' },
  { symbol: 'TRX', name: 'Tron', decimals: 6, kind: 'CRYPTO' as const, priceSource: 'median:binance,coinbase,kraken' },
  { symbol: 'SOL', name: 'Solana', decimals: 9, kind: 'CRYPTO' as const, priceSource: 'median:binance,coinbase,kraken' },
  { symbol: 'BNB', name: 'BNB', decimals: 18, kind: 'CRYPTO' as const, priceSource: 'median:binance,coinbase,kraken' },
  { symbol: 'USD', name: 'US Dollar', decimals: 2, kind: 'FIAT' as const, priceSource: null },
  { symbol: 'EUR', name: 'Euro', decimals: 2, kind: 'FIAT' as const, priceSource: 'ecb' },
  { symbol: 'ARS', name: 'Argentine Peso', decimals: 2, kind: 'FIAT' as const, priceSource: 'mep' },
];

const CHAINS = [
  { id: 'tron', name: 'Tron', standard: 'TRC-20', confirmations: 19, coinType: 195, explorerTx: 'https://tronscan.org/#/transaction/' },
  { id: 'sol', name: 'Solana', standard: 'SPL', confirmations: 0, coinType: 501, explorerTx: 'https://solscan.io/tx/' },
  { id: 'bnb', name: 'BNB Chain', standard: 'BEP-20', confirmations: 15, coinType: 60, explorerTx: 'https://bscscan.com/tx/' },
];

const ASSET_CHAINS = [
  { asset: 'USDT', chain: 'tron', contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' },
  { asset: 'USDT', chain: 'sol', contract: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB' },
  { asset: 'USDT', chain: 'bnb', contract: '0x55d398326f99059fF775485246999027B3197955' },
  { asset: 'TRX', chain: 'tron', contract: null },
  { asset: 'SOL', chain: 'sol', contract: null },
  { asset: 'BNB', chain: 'bnb', contract: null },
];

// SEND stays at 0 bps on purpose: a transfer is not a percentage. The charge is the fixed
// fee in @halley/shared (`CRYPTO_NETWORK_TRANSFER_FEE`: TRC20 13 USD, BNB 11 USD, SOL 11 USD;
// `ARS_TRANSFER_FEE` 400 ARS). The 10 USD base is already inside the crypto figures.
const SPREAD_RULES = [
  { pair: '*', operation: 'CONVERT', tier: 0, bps: 100 },
  { pair: '*', operation: 'CASH', tier: 0, bps: 150 },
  { pair: '*', operation: 'SEND', tier: 0, bps: 0 },
];

// USD/EUR stay as placeholders. ARS CVUs are issued per payin by Vita Orchestrator.
const DEPOSIT_INSTRUCTIONS = [
  {
    currency: 'ARS', rail: 'AR_TRANSFER',
    details: [['Proveedor', 'Vita Orchestrator'], ['Nota', 'El CVU se asigna al crear cada depósito']],
  },
  {
    currency: 'USD', rail: 'US_ACH',
    details: [['Beneficiary', 'Halley Custody Inc.'], ['Bank', 'Evolve Bank & Trust'], ['Routing (ACH & wire)', '084106768'], ['Account number', '9800123456'], ['Account type', 'Checking'], ['Bank address', '6070 Poplar Ave, Memphis, TN 38119']],
  },
  {
    currency: 'EUR', rail: 'EU_SEPA',
    details: [['Beneficiary', 'Halley Custody B.V.'], ['IBAN', 'NL91 ABNA 0417 1643 00'], ['BIC', 'ABNANL2A'], ['Bank', 'ABN AMRO, Amsterdam']],
  },
];

async function main() {
  for (const a of ASSETS) await prisma.asset.upsert({ where: { symbol: a.symbol }, create: a, update: a });
  for (const c of CHAINS) await prisma.chain.upsert({ where: { id: c.id }, create: c, update: c });
  for (const ac of ASSET_CHAINS) {
    await prisma.assetChain.upsert({ where: { asset_chain: { asset: ac.asset, chain: ac.chain } }, create: ac, update: ac });
  }
  for (const r of SPREAD_RULES) {
    await prisma.spreadRule.upsert({
      where: { pair_operation_tier: { pair: r.pair, operation: r.operation, tier: r.tier } },
      create: { ...r, updatedBy: 'seed' },
      update: {}, // never overwrite a rule an operator has tuned
    });
  }
  for (const d of DEPOSIT_INSTRUCTIONS) {
    await prisma.depositInstruction.upsert({ where: { currency: d.currency }, create: d, update: d });
  }
  console.log('Seeded: %d assets, %d chains, %d spread rules, %d deposit instructions',
    ASSETS.length, CHAINS.length, SPREAD_RULES.length, DEPOSIT_INSTRUCTIONS.length);
}

main().finally(() => prisma.$disconnect());
