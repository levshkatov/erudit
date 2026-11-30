import { Worker } from 'node:worker_threads';
import type { WorkerJob, WorkerResult } from '../bot/worker.ts';
import type { ILogger } from '../types/container/logger.ts';
import type { BotDecision, BotRequest, BotWord } from '../types/game/bot.ts';
import type { IBotService } from '../types/services/bot.ts';

/** A job that takes longer than this is answered with a pass and the worker is restarted */
const JOB_TIMEOUT_MS = 20_000;

type Pending = {
  reject: (err: Error) => void;
  resolve: (decision: BotDecision) => void;
  timer: NodeJS.Timeout;
};

/**
 * One worker thread for all games with the computer. Requests queue up in the worker; a search
 * takes well under a second and every bot move waits a few seconds anyway, so one thread is enough
 * for a handful of games. Each extra worker would hold its own copy of the trie and the engine.
 */
export class BotService implements IBotService {
  private readonly logger: ILogger;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private stopping = false;
  private readonly words: BotWord[];

  private worker: Worker | null = null;
  private constructor(words: BotWord[], logger: ILogger) {
    this.words = words;
    this.logger = logger;
  }

  static async init(words: BotWord[], logger: ILogger): Promise<BotService> {
    const service = new BotService(words, logger);
    await service.start();
    return service;
  }

  async decide(request: BotRequest): Promise<BotDecision> {
    if (!this.worker) await this.start();
    const id = this.nextId++;
    return new Promise<BotDecision>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Bot search timed out'));
        void this.restart('timeout');
      }, JOB_TIMEOUT_MS);
      this.pending.set(id, { reject, resolve, timer });
      this.worker!.postMessage({ id, request } satisfies WorkerJob);
    });
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.failAll(new Error('Bot service stopped'));
    await this.worker?.terminate();
    this.worker = null;
  }

  private failAll(err: Error): void {
    for (const [id, job] of this.pending) {
      clearTimeout(job.timer);
      job.reject(err);
      this.pending.delete(id);
    }
  }

  private async restart(reason: string): Promise<void> {
    this.logger.warn({ reason }, 'Restarting the bot worker');
    const old = this.worker;
    this.worker = null;
    this.failAll(new Error(`Bot worker restarted: ${reason}`));
    await old?.terminate();
    if (!this.stopping) await this.start();
  }

  private async start(): Promise<void> {
    const started = Date.now();
    const worker = new Worker(new URL('../bot/worker.ts', import.meta.url), {
      workerData: { words: this.words },
    });
    await new Promise<void>((resolve, reject) => {
      const onReady = (msg: { ready?: boolean; trieNodes?: number }) => {
        if (!msg.ready) return;
        worker.off('message', onReady);
        this.logger.info(
          { ms: Date.now() - started, trieNodes: msg.trieNodes, words: this.words.length },
          'Bot worker ready'
        );
        resolve();
      };
      worker.on('message', onReady);
      worker.once('error', reject);
    });
    worker.on('message', (msg: WorkerResult) => {
      const job = this.pending.get(msg.id);
      if (!job) return;
      this.pending.delete(msg.id);
      clearTimeout(job.timer);
      if ('error' in msg) job.reject(new Error(msg.error));
      else {
        this.logger.debug({ ms: msg.ms, type: msg.decision.type }, 'Bot decided');
        job.resolve(msg.decision);
      }
    });
    worker.on('error', (err) => {
      this.logger.error({ err }, 'Bot worker failed');
      void this.restart('error');
    });
    this.worker = worker;
  }
}
