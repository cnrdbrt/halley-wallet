import { describe, expect, it } from 'vitest';
import { ARS_TRANSFER_FEE, CRYPTO_NETWORK_TRANSFER_FEE, CRYPTO_WITHDRAWAL_MINIMUM, USDT_WITHDRAWAL_FEE_USD } from '../src/fees';

describe('transfer fees', () => {
  it('names one fixed crypto fee per network and leaves the amount for Slot', () => {
    expect(Object.keys(CRYPTO_NETWORK_TRANSFER_FEE).sort()).toEqual(['BEP20', 'ERC20', 'SPL', 'TRC20']);
    for (const row of Object.values(CRYPTO_NETWORK_TRANSFER_FEE)) {
      expect(row.asset).toBe('USDT');
      expect(row.amount).toBeNull();
    }
  });

  it('charges a flat 400 ARS on a peso transfer, whatever the size', () => {
    expect(ARS_TRANSFER_FEE).toEqual({ asset: 'ARS', amount: '400' });
  });

  it('keeps the withdrawal fee and the crypto minimums that were already set', () => {
    expect(USDT_WITHDRAWAL_FEE_USD).toBe('10');
    expect(CRYPTO_WITHDRAWAL_MINIMUM).toEqual({ USDT: '1', TRX: '2', SOL: '0.005', BNB: '0.001' });
  });
});
