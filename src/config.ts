import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { parse as parseYaml } from 'yaml';

dotenv.config();

// ── Env validation ──────────────────────────────────────────────

const envSchema = z.object({
  TWITTER_BEARER_TOKEN: z.string().min(1, 'TWITTER_BEARER_TOKEN is required'),
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN is required'),
  TELEGRAM_CHAT_ID: z.string().min(1, 'TELEGRAM_CHAT_ID is required'),
  OPENROUTER_API_KEY: z.string().min(1, 'OPENROUTER_API_KEY is required'),
  HERMES_BIN: z.string().default('hermes'),
});

export type Env = z.infer<typeof envSchema>;

// ── Config YAML schema ──────────────────────────────────────────

const topicSchema = z.object({
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).min(1),
  min_likes: z.number().int().nonnegative().default(50),
  min_retweets: z.number().int().nonnegative().default(5),
  languages: z.array(z.string()).default(['en']),
});

const configSchema = z.object({
  schedule: z.object({
    cron: z.string().default('0 * * * *'),
    timezone: z.string().default('UTC'),
  }),
  topics: z.record(z.string(), topicSchema),
  filters: z.object({
    exclude_replies: z.boolean().default(true),
    lookback_hours: z.number().int().positive().default(24),
    max_tweets_per_topic: z.number().int().positive().default(15),
    min_banger_score: z.number().int().min(0).max(10).default(7),
    max_digest_items: z.number().int().positive().default(5),
  }),
  hermes: z.object({
    bin: z.string().default('hermes'),
    model: z.string().default('nousresearch/hermes-3-llama-3.1-405b'),
    provider: z.string().default('openrouter'),
    max_tokens: z.number().int().positive().default(2000),
    timeout_ms: z.number().int().positive().default(120_000),
  }),
  telegram: z.object({
    send_empty_digest: z.boolean().default(false),
    parse_mode: z.enum(['Markdown', 'HTML']).default('Markdown'),
  }),
  data: z.object({
    dir: z.string().default('./data'),
    seen_tweets_ttl_days: z.number().int().positive().default(30),
  }),
});

export type Config = z.infer<typeof configSchema>;
export type Topic = z.infer<typeof topicSchema>;

// ── Loaders ─────────────────────────────────────────────────────

export function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Missing environment variables:');
    for (const issue of parsed.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return parsed.data;
}

export function loadConfig(configPath?: string): Config {
  const path = configPath ?? resolve(process.cwd(), 'config.yaml');
  const raw = readFileSync(path, 'utf-8');
  const yaml = parseYaml(raw);

  const parsed = configSchema.safeParse(yaml);
  if (!parsed.success) {
    console.error('Invalid config.yaml:');
    for (const issue of parsed.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return parsed.data;
}
