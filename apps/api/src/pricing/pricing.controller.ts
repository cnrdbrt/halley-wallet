import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { isCrypto } from '@halley/shared';
import { fail } from '../common/api-exception';
import { AuthGuard } from '../common/auth.guard';
import { PricingService } from './pricing.service';

@UseGuards(AuthGuard)
@Controller()
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Get('prices')
  prices() {
    return this.pricing.prices();
  }

  @Get('assets/:symbol/stats')
  stats(@Param('symbol') symbol: string) {
    const sym = symbol.toUpperCase();
    if (!isCrypto(sym)) return fail('NOT_FOUND', 'Unknown asset', undefined, 404);
    return this.pricing.stats(sym);
  }
}
