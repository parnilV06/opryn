import type { StorageAdapter } from 'grammy';
import { redis } from '../db/redis.js';
import { logger } from '../utils/logger.js';

/**
 * Session data kept per Telegram chat. Phase 2 extends this with onboarding state.
 */
export type SessionData = Record<string, unknown>;

const SESSION_PREFIX = 'opryn:session:';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

/**
 * grammY storage adapter backed by Redis, so bot sessions survive restarts.
 */
export class RedisSessionStorage implements StorageAdapter<SessionData> {
  constructor(
    private readonly prefix: string = SESSION_PREFIX,
    private readonly ttlSeconds: number = SESSION_TTL_SECONDS,
  ) {}

  async read(key: string): Promise<SessionData | undefined> {
    const raw = await redis.get(this.prefix + key);

    if (raw === null) {
      return undefined;
    }

    try {
      return JSON.parse(raw) as SessionData;
    } catch (err) {
      logger.warn({ err, key }, 'Discarding unparsable bot session');
      await this.delete(key);
      return undefined;
    }
  }

  async write(key: string, value: SessionData): Promise<void> {
    await redis.set(this.prefix + key, JSON.stringify(value), 'EX', this.ttlSeconds);
  }

  async delete(key: string): Promise<void> {
    await redis.del(this.prefix + key);
  }
}
