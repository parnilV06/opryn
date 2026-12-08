import Fastify from 'fastify';
import { env } from './config/env.js';
import { checkPostgresHealth, disconnectPrisma } from './db/client.js';
import { checkRedisHealth, disconnectRedis } from './db/redis.js';
import { logger } from './utils/logger.js';

const app = Fastify({
  loggerInstance: logger,
});

app.get('/health', async (_request, reply) => {
  const [pgResult, redisResult] = await Promise.allSettled([
    checkPostgresHealth(),
    checkRedisHealth(),
  ]);

  const postgresOk = pgResult.status === 'fulfilled';
  const redisOk = redisResult.status === 'fulfilled';

  if (!postgresOk) {
    logger.error({ err: pgResult.reason }, 'Postgres healthcheck failed');
  }
  if (!redisOk) {
    logger.error({ err: redisResult.reason }, 'Redis healthcheck failed');
  }

  const healthy = postgresOk && redisOk;

  return reply.status(healthy ? 200 : 503).send({
    status: healthy ? 'ok' : 'degraded',
    checks: {
      postgres: postgresOk ? 'up' : 'down',
      redis: redisOk ? 'up' : 'down',
    },
    timestamp: new Date().toISOString(),
  });
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'Received shutdown signal, closing server and connections');

  try {
    await app.close();
    await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

async function start(): Promise<void> {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    logger.info({ port: env.PORT, mode: env.BOT_MODE }, 'Opryn server listening');
  } catch (err) {
    logger.error({ err }, 'Failed to start Opryn server');
    await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
    process.exit(1);
  }
}

void start();
