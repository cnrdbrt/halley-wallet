// Hosts the orchestrator microservice inside the API process.
// A separate worker can import VitaOrchestrator from @halley/shared and serve the same contracts.
import { Module } from '@nestjs/common';
import { MemoryVitaBusiness, MemoryWeb3, VitaOrchestrator } from '@halley/shared';
import { OrchestratorController } from './orchestrator.controller';

@Module({
  controllers: [OrchestratorController],
  providers: [{
    provide: VitaOrchestrator,
    useFactory: () => new VitaOrchestrator({ vita: new MemoryVitaBusiness(), web3: new MemoryWeb3() }),
  }],
})
export class OrchestratorModule {}
