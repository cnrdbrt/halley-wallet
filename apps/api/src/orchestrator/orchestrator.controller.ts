// REST surface of the Vita orchestrator. The microservice that actually
// talks to Vita Wallet Business and to the house Web3 is VitaOrchestrator.
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { OrchestratorError, type VitaOrchestrator } from '@halley/shared';
import { ApiException } from '../common/api-exception';

function run<T>(work: () => T): T {
  try {
    return work();
  } catch (e) {
    if (e instanceof OrchestratorError) throw new ApiException(e.code, e.message);
    throw e;
  }
}

@Controller('orchestrator')
export class OrchestratorController {
  constructor(private readonly msp: VitaOrchestrator) {}

  @Get('users/:userId')
  user(@Param('userId') userId: string) {
    return run(() => ({ balances: this.msp.balances(userId), history: this.msp.history(userId), pool: { ARS: this.msp.pool('ARS'), USDT: this.msp.pool('USDT') } }));
  }

  @Get('operations')
  operations(@Query('userId') userId?: string) {
    return this.msp.list(userId || undefined);
  }

  @Get('operations/:id')
  operation(@Param('id') id: string) {
    return run(() => this.msp.get(id));
  }

  /** 1. Pay-in de terceros. Vita crea el link. El saldo no se mueve. */
  @Post('payins')
  payin(@Body() body: { userId: string; amount: string; issue?: string }) {
    return this.msp.openPayin(body).catch(asApi);
  }

  /** Webhook de Vita: el cliente pagó. Tokeniza y deja pendiente. */
  @Post('payins/:id/received')
  payinReceived(@Param('id') id: string, @Body() body: { amount?: string }) {
    return run(() => this.msp.payinReceived(id, body.amount));
  }

  /** 2. Depósito del mismo titular. */
  @Post('deposits')
  deposit(@Body() body: { userId: string; amount: string; cuit: string; reference?: string }) {
    return run(() => this.msp.openDeposit(body));
  }

  @Post('deposits/:id/received')
  depositReceived(@Param('id') id: string, @Body() body: { amount: string; cuit: string }) {
    return run(() => this.msp.depositReceived(id, body));
  }

  /** Acreditación manual. Vale para pay-in, depósito y recepción de USDT. */
  @Post('operations/:id/accredit')
  accredit(@Param('id') id: string, @Body() body: { operatorId: string }) {
    return run(() => this.msp.accredit(id, body.operatorId ?? ''));
  }

  /** 3 y 4. Swaps. Vita hace el exchange. El libro anota el saldo del usuario. */
  @Post('swaps')
  swap(@Body() body: { userId: string; from: 'ARS' | 'USDT'; to: 'ARS' | 'USDT'; amount: string }) {
    return this.msp.swap(body).catch(asApi);
  }

  /** 5. Recepción de USDT. Dirección propia, no la de Vita. */
  @Post('usdt/addresses')
  usdtAddress(@Body() body: { userId: string }) {
    return this.msp.openUsdtReceive(body.userId).catch(asApi);
  }

  /** Aviso de Vital Wallet: entró USDT en cadena. */
  @Post('usdt/inbounds')
  usdtInbound(@Body() body: { identifier: string; amount: string; txid: string }) {
    return this.msp.usdtInbound(body).catch(asApi);
  }

  /** 6. Payout cripto desde la Web3 propia. */
  @Post('payouts/crypto')
  payoutCrypto(@Body() body: { userId: string; amount: string; address: string }) {
    return this.msp.payoutCrypto(body).catch(asApi);
  }

  /** 7. Payout pesos. Vita manda el banco. El equipo valida el historial. */
  @Post('payouts/pesos')
  payoutPesos(@Body() body: { userId: string; amount: string; cbu: string; cuit: string; holder: string }) {
    return this.msp.payoutPesos(body).catch(asApi);
  }

  @Post('payouts/pesos/:id/finish')
  finishPesos(@Param('id') id: string, @Body() body: { status: 'completed' | 'denied' }) {
    return run(() => this.msp.finishPesos(id, body.status));
  }
}

function asApi(e: unknown): never {
  if (e instanceof OrchestratorError) throw new ApiException(e.code, e.message);
  throw e;
}
