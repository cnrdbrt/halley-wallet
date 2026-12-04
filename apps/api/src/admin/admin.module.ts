import { Module } from '@nestjs/common';
import { CoreModule } from '../core.module';
import { AdminAuthService } from './admin-auth.service';
import { AdminConfigController } from './admin-config.controller';
import { AdminAuthController, AdminController } from './admin.controller';
import { AdminGuard, AuditInterceptor } from './admin.guard';
import { ApprovalsService } from './approvals.service';

@Module({
  imports: [CoreModule],
  controllers: [AdminAuthController, AdminController, AdminConfigController],
  providers: [AdminAuthService, ApprovalsService, AdminGuard, AuditInterceptor],
  exports: [AdminAuthService, ApprovalsService],
})
export class AdminModule {}
