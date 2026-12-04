// Hosts the orchestrator microservice inside the API process.
// A separate worker can import VitaOrchestrator from @halley/shared and serve the same contracts.
import { Module } from '@nestjs/common';
import { MemoryVitaBusiness, MemoryWeb3, VitaOrchestrator } from '@halley/shared';
import { OrchestratorController } from './orchestrator.controller';

@Module({
  controllers: [OrchestratorController],
  providers: [{
    provide: VitaOrchestrator,
    useFactory: async () => {
      const msp = new VitaOrchestrator({ vita: new MemoryVitaBusiness(), web3: new MemoryWeb3() });
      // Demo float so swaps and payouts have pool inventory. Real Vita credentials replace this adapter.
      await msp.fundPool('USDT', '1000', 'web3');
      await msp.fundPool('ARS', '5000000', 'fiat');
      return msp;
    },
  }],
})
export class OrchestratorModule {}
