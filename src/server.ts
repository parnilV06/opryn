import Fastify from 'fastify';
import { webhookCallback } from 'grammy';
import { bot } from './bot/index.js';
import { registerCommandMenu } from './bot/commands/menu.js';
import { env } from './config/env.js';
import { checkPostgresHealth, disconnectPrisma } from './db/client.js';
import { checkRedisHealth, disconnectRedis } from './db/redis.js';
import { logger } from './utils/logger.js';

const ALLOWED_UPDATES = ['message', 'callback_query'] as const;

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

let webhookPath: string | null = null;

if (env.BOT_MODE === 'webhook') {
  // grammY validates X-Telegram-Bot-Api-Secret-Token (constant-time) before handling updates.
  webhookPath = new URL(env.WEBHOOK_URL ?? '').pathname || '/webhook';

  app.post(
    webhookPath,
    webhookCallback(bot, 'fastify', { secretToken: env.TELEGRAM_WEBHOOK_SECRET }),
  );
}

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'Received shutdown signal, closing server and connections');

  try {
    await app.close();

    if (bot.isRunning()) {
      await bot.stop();
      logger.info('Telegram bot stopped');
    }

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

async function startPolling(): Promise<void> {
  try {
    // A stale webhook blocks getUpdates, so clear it before long polling.
    await bot.api.deleteWebhook({ drop_pending_updates: false });
    await bot.start({
      allowed_updates: [...ALLOWED_UPDATES],
      onStart: (info) => logger.info({ username: info.username }, 'Bot started (polling)'),
    });
  } catch (err) {
    logger.error(
      { err },
      'Telegram polling failed; HTTP server stays up. Check TELEGRAM_BOT_TOKEN.',
    );
  }
}

async function startWebhook(): Promise<void> {
  if (webhookPath === null || !env.WEBHOOK_URL) {
    throw new Error('WEBHOOK_URL is required when BOT_MODE=webhook');
  }

  await bot.api.setWebhook(env.WEBHOOK_URL, {
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: [...ALLOWED_UPDATES],
  });
  logger.info({ webhookUrl: env.WEBHOOK_URL, path: webhookPath }, 'Telegram webhook registered');
}

async function start(): Promise<void> {
  const host = env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';

  try {
    await app.listen({ port: env.PORT, host });
    logger.info({ port: env.PORT, host, mode: env.BOT_MODE }, 'Opryn server listening');

    // Shows the Menu button and `/` autocomplete. Never fails the startup.
    await registerCommandMenu(bot);

    if (env.BOT_MODE === 'webhook') {
      await startWebhook();
    } else {
      void startPolling();
    }
  } catch (err) {
    logger.error({ err }, 'Failed to start Opryn server');
    await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
    process.exit(1);
  }
}

void start();
