// Background jobs on BullMQ (HALLEY-SPEC §6.3): withdrawal state machine, fiat settlement,
// deposit scanning, sweeps and the solvency monitor. With RUN_WORKERS=false the API only enqueues
// and `node dist/worker.js` processes — the queue is the boundary between the two deployables.
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { CONFIG, type Config } from '../config';

export type JobKind = 'WITHDRAWAL' | 'FIAT' | 'DEPOSIT_SCAN' | 'SWEEP' | 'SOLVENCY' | 'VITA_SWAP';
/** Return `{ againInMs }` to be called again later (e.g. still waiting for confirmations). */
export type JobHandler = (id: string) => Promise<void | { againInMs: number }>;

const QUEUE = 'halley-jobs';

@Injectable()
export class SettlementService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Jobs');
  private readonly handlers = new Map<JobKind, JobHandler>();
  private queue!: Queue;
  private worker?: Worker;
  private connections: Redis[] = [];

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  private connect() {
    const c = new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
    this.connections.push(c);
    return c;
  }

  onModuleInit() {
    this.queue = new Queue(QUEUE, { connection: this.connect() });
    if (!this.config.RUN_WORKERS) return;
    this.worker = new Worker(
      QUEUE,
      async (job) => {
        const kind = job.name as JobKind;
        const handler = this.handlers.get(kind);
        if (!handler) throw new Error(`No handler for ${kind}`);
        const { id } = job.data as { id: string };
        const out = await handler(id);
        if (out?.againInMs) await this.schedule(kind, id, out.againInMs);
      },
      { connection: this.connect(), concurrency: 4 },
    );
    this.worker.on('failed', (job, err) => this.log.error(`${job?.name} ${(job?.data as { id?: string })?.id} failed: ${err.message}`));
  }

  register(kind: JobKind, handler: JobHandler) {
    this.handlers.set(kind, handler);
  }

  /**
   * One-shot job. Handlers are idempotent and claim their row before acting, so a duplicate
   * delivery is harmless; failures retry with exponential backoff.
   */
  async schedule(kind: JobKind, id: string, delayMs = 0) {
    await this.queue.add(kind, { id }, {
      delay: delayMs, attempts: 8, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: 500, removeOnFail: 5000,
    });
  }

  /** Fixed-interval job, de-duplicated across restarts and across API instances. */
  async every(kind: JobKind, ms: number) {
    await this.queue.upsertJobScheduler(`every:${kind}`, { every: ms }, { name: kind, data: { id: kind }, opts: { removeOnComplete: 50, removeOnFail: 200 } });
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }
}
