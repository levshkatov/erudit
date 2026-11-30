/**
 * Worker thread entry: builds the bots' word trie once, then answers move requests one by one.
 * Runs off the main thread so a long search never blocks the server's event loop.
 */
import { parentPort, workerData } from 'node:worker_threads';
import type { BotDecision, BotRequest, BotWord } from '../types/game/bot.ts';
import { decide } from './strategy.ts';
import { Trie } from './trie.ts';

export type WorkerJob = { id: number; request: BotRequest };
export type WorkerResult =
  { decision: BotDecision; id: number; ms: number } | { error: string; id: number };

const { words } = workerData as { words: BotWord[] };
const trie = Trie.build(words);
parentPort!.postMessage({ ready: true, trieNodes: trie.size });

parentPort!.on('message', ({ id, request }: WorkerJob) => {
  const started = Date.now();
  try {
    const decision = decide(request, trie, Math.random);
    parentPort!.postMessage({ decision, id, ms: Date.now() - started } satisfies WorkerResult);
  } catch (err) {
    parentPort!.postMessage({ error: (err as Error).message, id } satisfies WorkerResult);
  }
});
