import 'dotenv/config';
import { z } from 'zod';

/**
 * Aiven shows the Valkey URL as `valkeys://`, which `ioredis` does not know.
 * Both schemes mean TLS, so normalize to `rediss://` before validation.
 */
function normalizeRedisUrl(value: string | undefined): string | undefined {
  if (value === undefined) {
    return value;
  }
  return value.trim().replace(/^valkeys:\/\//, 'rediss://');
}

if (process.env.REDIS_URL !== undefined) {
  process.env.REDIS_URL = normalizeRedisUrl(process.env.REDIS_URL);
}

const requiredString = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .trim()
    .min(1, `${name} cannot be empty`);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: requiredString('DATABASE_URL').refine(
      (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
      'DATABASE_URL must start with postgres:// or postgresql://',
    ),
    REDIS_URL: requiredString('REDIS_URL').refine(
      (val) => val.startsWith('redis://') || val.startsWith('rediss://'),
      'REDIS_URL must start with redis://, rediss:// or valkeys://',
    ),
    TELEGRAM_BOT_TOKEN: requiredString('TELEGRAM_BOT_TOKEN'),
    TELEGRAM_WEBHOOK_SECRET: z.string().trim().optional().default(''),
    WEBHOOK_URL: z.string().trim().optional(),
    BOT_MODE: z.enum(['polling', 'webhook']).default('polling'),
    // Optional: Phase 3 ingestion skips Adzuna when these are unset.
    ADZUNA_APP_ID: z.string().trim().optional(),
    ADZUNA_APP_KEY: z.string().trim().optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((data, ctx) => {
    if (data.BOT_MODE !== 'webhook') {
      return;
    }

    if (data.TELEGRAM_WEBHOOK_SECRET.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['TELEGRAM_WEBHOOK_SECRET'],
        message: 'TELEGRAM_WEBHOOK_SECRET is required when BOT_MODE=webhook',
      });
    }

    if (data.WEBHOOK_URL === undefined || data.WEBHOOK_URL.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEBHOOK_URL'],
        message: 'WEBHOOK_URL is required when BOT_MODE=webhook',
      });
      return;
    }

    if (!URL.canParse(data.WEBHOOK_URL) || !data.WEBHOOK_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEBHOOK_URL'],
        message: 'WEBHOOK_URL must be a valid https:// URL',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formattedErrors = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');

  process.stderr.write(`Invalid environment configuration:\n${formattedErrors}\n`);
  process.exit(1);
}

export type Env = z.infer<typeof envSchema>;
export const env: Env = parsed.data;
