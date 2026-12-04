import { describe, expect, it } from 'vitest';
import { pickVitaWallet, vitaReadyToSwap, type VitaCollectionWallet } from '../src/vita';

const w = (over: Partial<VitaCollectionWallet> & { id: string }): VitaCollectionWallet => ({
  monthly_limit_usd: 2500,
  monthly_volume_usd: 0,
  available_usd: 2500,
  ars_balance: 0,
  ...over,
});

describe('Vita collection wallet rotation', () => {
  it('picks the wallet with the lowest monthly volume', () => {
    const picked = pickVitaWallet([
      w({ id: 'b', monthly_volume_usd: 400, name: 'high' }),
      w({ id: 'a', monthly_volume_usd: 10, name: 'low' }),
    ]);
    expect(picked?.id).toBe('a');
  });

  it('skips a wallet that already used its monthly USD cap', () => {
    const picked = pickVitaWallet([
      w({ id: 'full', monthly_volume_usd: 2500 }),
      w({ id: 'open', monthly_volume_usd: 900 }),
    ]);
    expect(picked?.id).toBe('open');
  });

  it('skips a wallet with no remaining USD capacity and breaks ties by id', () => {
    expect(pickVitaWallet([w({ id: 'z', available_usd: 0 }), w({ id: 'a', available_usd: 0 })])).toBeNull();
    const tied = pickVitaWallet([
      w({ id: 'm', monthly_volume_usd: 5 }),
      w({ id: 'a', monthly_volume_usd: 5 }),
    ]);
    expect(tied?.id).toBe('a');
  });

  it('uses current_month_volume_usd when the list field is absent', () => {
    const picked = pickVitaWallet([
      w({ id: 'old', monthly_volume_usd: undefined, current_month_volume_usd: 20 }),
      w({ id: 'newer', monthly_volume_usd: undefined, current_month_volume_usd: 800 }),
    ]);
    expect(picked?.id).toBe('old');
  });

  it('holds the swap until 50,000 ARS', () => {
    expect(vitaReadyToSwap(49999.99)).toBe(false);
    expect(vitaReadyToSwap(50_000)).toBe(true);
  });
});
