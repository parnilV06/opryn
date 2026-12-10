import type { Context, SessionFlavor } from 'grammy';
import type { ConversationFlavor } from '@grammyjs/conversations';
import type { SessionData } from './session.js';

/**
 * Bot context: Redis-backed session data plus the conversations plugin.
 * Conversation code uses this same type, as shown in the grammY docs.
 */
export type BotContext = Context & SessionFlavor<SessionData> & ConversationFlavor<Context>;
