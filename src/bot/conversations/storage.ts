import type {
  ConversationData,
  ConversationStorage,
  VersionedState,
} from '@grammyjs/conversations';
import { redis } from '../../db/redis.js';
import { logger } from '../../utils/logger.js';
import type { BotContext } from '../types.js';

/**
 * Redis-backed conversation state (docs/TRD.MD §3), keyed per chat like the
 * session. An open onboarding or preference menu survives a bot restart.
 */
const CONVERSATION_PREFIX = 'opryn:conversation:';
const CONVERSATION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const conversationStorage: ConversationStorage<BotContext, ConversationData> = {
  async read(key: string): Promise<VersionedState<ConversationData> | undefined> {
    const raw = await redis.get(CONVERSATION_PREFIX + key);
    if (raw === null) {
      return undefined;
    }

    try {
      return JSON.parse(raw) as VersionedState<ConversationData>;
    } catch (err) {
      logger.warn({ err, key }, 'Discarding unparsable conversation state');
      await this.delete(key);
      return undefined;
    }
  },

  async write(key: string, state: VersionedState<ConversationData>): Promise<void> {
    await redis.set(CONVERSATION_PREFIX + key, JSON.stringify(state), 'EX', CONVERSATION_TTL_SECONDS);
  },

  async delete(key: string): Promise<void> {
    await redis.del(CONVERSATION_PREFIX + key);
  },
};

/** Drops any open conversation for a chat (`/delete`). */
export async function clearConversationState(chatId: number | bigint | string): Promise<void> {
  await redis.del(CONVERSATION_PREFIX + String(chatId));
}
