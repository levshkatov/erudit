import { initApp } from './container/container.ts';

const app = await initApp();
const { config, logger } = app.container;

await app.server.listen({ host: config.host, port: config.port });
logger.info(`Erudit is listening on http://${config.host}:${config.port} (${config.env})`);

let stopping = false;
const shutdown = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'Shutting down');
  // SSE connections never end on their own: don't wait for them forever
  setTimeout(() => process.exit(0), 5000).unref();
  await app.stop();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));
