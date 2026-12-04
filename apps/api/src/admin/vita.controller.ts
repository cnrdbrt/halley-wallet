// Operator actions on Vita Orchestrator: accreditation and the ARS → USDT swap.
import { Controller, Get, HttpCode, Param, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { VitaService } from '../vita/vita.service';
import { AdminGuard, AuditInterceptor, Roles } from './admin.guard';

@UseGuards(AdminGuard)
@UseInterceptors(AuditInterceptor)
@Controller('admin/vita')
export class VitaAdminController {
  constructor(private readonly vita: VitaService) {}

  @Get()
  snapshot() {
    return this.vita.adminSnapshot();
  }

  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('payins/:id/accredit')
  accredit(@Param('id') id: string) {
    return this.vita.accredit(id);
  }

  @Roles('OWNER', 'OPS')
  @HttpCode(200)
  @Post('wallets/:id/swap')
  swap(@Param('id') id: string) {
    return this.vita.swap(id);
  }
}
