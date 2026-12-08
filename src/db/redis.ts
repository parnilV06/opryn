import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export function createRedisClient(overrides: RedisOptions = {}): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    ...overrides,
  });

  client.on('error', (err) => {
    logger.error({ err }, 'Redis client error');
  });

  return client;
}

const globalForRedis = globalThis as unknown as {
  redis?: Redis;
};

export const redis: Redis = globalForRedis.redis ?? createRedisClient();

if (env.NODE_ENV !== 'production') {
  globalForRedis.redis = redis;
}

export async function checkRedisHealth(timeoutMs = 2000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Redis healthcheck timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([redis.ping(), timeoutPromise]);
    if (response !== 'PONG') {
      throw new Error(`Unexpected Redis PING response: ${response}`);
    }
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function disconnectRedis(): Promise<void> {
  if (redis.status === 'end') {
    return;
  }

  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
  logger.info('Redis connection closed');
}
