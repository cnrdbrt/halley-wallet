import { describe, expect, it } from 'vitest';
import { D } from '../src/money';
import { MemoryVitaBusiness, MemoryWeb3, OrchestratorError, VitaOrchestrator } from '../src/vita-msp';

function book() {
  let n = 0;
  const msp = new VitaOrchestrator({
    vita: new MemoryVitaBusiness(),
    web3: new MemoryWeb3(),
    id: () => `id${++n}`,
    now: () => 1_700_000_000_000 + n,
  });
  return msp;
}

describe('Vita orchestrator MSP', () => {
  it('runs the seven flows against one ledger', async () => {
    const msp = book();
    await msp.fundPool('USDT', '100', 'web3');
    await msp.fundPool('ARS', '100000', 'fiat');

    const link = await msp.openPayin({ userId: 'ana', amount: '50000', issue: 'cobro-ana' });
    expect(link.status).toBe('link_open');
    expect(link.url).toContain('vitawallet.io');
    expect(msp.balances('ana').ARS).toBe('0');
    const pendingPayin = msp.payinReceived(link.id);
    expect(pendingPayin.status).toBe('pendiente');
    expect(msp.balances('ana').ARS).toBe('0');
    const credited = msp.accredit(pendingPayin.id, 'ops-1');
    expect(credited.status).toBe('acreditado');
    expect(msp.balances('ana').ARS).toBe('50000');

    const deposit = msp.openDeposit({ userId: 'ana', amount: '50000', cuit: '20111111112' });
    expect(() => msp.depositReceived(deposit.id, { amount: '50000', cuit: '20999999999' })).toThrow(OrchestratorError);
    const pendingDeposit = msp.depositReceived(deposit.id, { amount: '50000', cuit: '20111111112' });
    msp.accredit(pendingDeposit.id, 'ops-1');
    expect(msp.balances('ana').ARS).toBe('100000');

    const toUsdt = await msp.swap({ userId: 'ana', from: 'ARS', to: 'USDT', amount: '100000' });
    expect(toUsdt.flow).toBe('swap_fiat_to_crypto');
    expect(msp.balances('ana').ARS).toBe('0');
    expect(D(msp.balances('ana').USDT).eq('70')).toBe(true);

    const receive = await msp.openUsdtReceive('ana');
    expect(receive.address?.startsWith('T')).toBe(true);
    const inbound = await msp.usdtInbound({ identifier: receive.identifier!, amount: '30', txid: 'tx-in' });
    expect(inbound.status).toBe('pendiente');
    expect(msp.balances('ana').USDT).toBe('70');
    msp.accredit(inbound.id, 'ops-1');
    expect(D(msp.balances('ana').USDT).eq('100')).toBe(true);

    const back = await msp.swap({ userId: 'ana', from: 'USDT', to: 'ARS', amount: '71' });
    expect(back.flow).toBe('swap_crypto_to_fiat');
    expect(D(msp.balances('ana').USDT).eq('29')).toBe(true);
    expect(D(msp.balances('ana').ARS).gt(0)).toBe(true);

    const cripto = await msp.payoutCrypto({ userId: 'ana', amount: '20', address: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb' });
    expect(cripto.status).toBe('settled');
    expect(cripto.txid).toBeTruthy();
    expect(D(msp.balances('ana').USDT).eq('9')).toBe(true);

    const pesos = msp.balances('ana').ARS;
    const fiat = await msp.payoutPesos({
      userId: 'ana', amount: pesos, cbu: '0000003100090000000001', cuit: '20111111112', holder: 'Ana',
    });
    expect(fiat.status).toBe('settled');
    expect(msp.balances('ana').ARS).toBe('0');
    expect(msp.ledger.reconcile()).toEqual([]);
    expect(msp.history('ana').length).toBeGreaterThan(5);
  });

  it('refuses a second accreditation and a payout the history cannot cover', async () => {
    const msp = book();
    const link = await msp.openPayin({ userId: 'ana', amount: '10' });
    const pending = msp.payinReceived(link.id);
    msp.accredit(pending.id, 'ops-1');
    expect(() => msp.accredit(pending.id, 'ops-1')).toThrow(/pendiente/);
    await expect(msp.payoutCrypto({
      userId: 'ana', amount: '1', address: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
    })).rejects.toThrow(OrchestratorError);
  });
});
