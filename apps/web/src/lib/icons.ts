// Logos and flags are bundled (not hot-linked) so the PWA shell and the extension work offline.
import bnb from 'cryptocurrency-icons/svg/color/bnb.svg';
import sol from 'cryptocurrency-icons/svg/color/sol.svg';
import trx from 'cryptocurrency-icons/svg/color/trx.svg';
import usdt from 'cryptocurrency-icons/svg/color/usdt.svg';
import ar from 'flag-icons/flags/1x1/ar.svg';
import us from 'flag-icons/flags/1x1/us.svg';
import type { AssetSymbol, ChainId } from '@halley/shared';
import eu from '../assets/eu.svg';

export const ASSET_ICON: Record<AssetSymbol, string> = { USDT: usdt, TRX: trx, SOL: sol, BNB: bnb, USD: us, EUR: eu, ARS: ar };
export const CHAIN_ICON: Record<ChainId, string> = { tron: trx, sol, bnb };
