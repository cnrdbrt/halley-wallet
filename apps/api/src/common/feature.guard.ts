import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CONFIG, type Config } from '../config';
import { ApiException } from './api-exception';

type Feature = keyof Config['features'];
export const RequireFeature = (f: Feature) => SetMetadata('feature', f);

const MESSAGE: Record<Feature, string> = {
  cash: 'Bank deposits and withdrawals are coming soon',
  imports: 'Importing a wallet is coming soon',
  telegram: 'Telegram sign-in is coming soon',
  cards: 'Cards are coming soon',
  passkeys: 'Passkeys are coming soon',
};

/** Whole controllers that are only honest in mock mode (MockRail, simulated imports) are switched off on real chains. */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const feature = this.reflector.getAllAndOverride<Feature | undefined>('feature', [ctx.getHandler(), ctx.getClass()]);
    if (feature && !this.config.features[feature]) throw new ApiException('FEATURE_UNAVAILABLE', MESSAGE[feature], undefined, 503);
    return true;
  }
}
