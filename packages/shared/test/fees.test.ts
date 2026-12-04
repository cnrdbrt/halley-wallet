import { describe, expect, it } from 'vitest';
import { ARS_TRANSFER_FEE, CRYPTO_NETWORK_TRANSFER_FEE, CRYPTO_WITHDRAWAL_MINIMUM, USDT_WITHDRAWAL_FEE_USD } from '../src/fees';

describe('transfer fees', () => {
  it('charges a flat USD fee per network, base of 10 already included', () => {
    expect(CRYPTO_NETWORK_TRANSFER_FEE.TRC20).toEqual({ asset: 'USD', amount: '13' });
    expect(CRYPTO_NETWORK_TRANSFER_FEE.BNB).toEqual({ asset: 'USD', amount: '11' });
    expect(CRYPTO_NETWORK_TRANSFER_FEE.SOL).toEqual({ asset: 'USD', amount: '11' });
  });

  it('charges a flat 400 ARS on a peso transfer, whatever the size', () => {
    expect(ARS_TRANSFER_FEE).toEqual({ asset: 'ARS', amount: '400' });
  });

  it('keeps the withdrawal fee and the crypto minimums that were already set', () => {
    expect(USDT_WITHDRAWAL_FEE_USD).toBe('10');
    expect(CRYPTO_WITHDRAWAL_MINIMUM).toEqual({ USDT: '1', TRX: '2', SOL: '0.005', BNB: '0.001' });
  });
});
