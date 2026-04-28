import { execa } from 'execa';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import type { RawTweet } from './twitter.js';
import type { Config, Env } from './config.js';

// ── Schema for Hermes response ──────────────────────────────────

const digestItemSchema = z.object({
  score: z.number().min(0).max(10),
  title: z.string(),
  take: z.string(),
  url: z.string().url(),
  author: z.string(),
  topic: z.string(),
});

const digestSchema = z.object({
  digest: z.array(digestItemSchema),
  summary: z.string(),
  skipped_count: z.number(),
  total_processed: z.number(),
});

export type DigestItem = z.infer<typeof digestItemSchema>;
export type Digest = z.infer<typeof digestSchema>;

// ── Build prompt ────────────────────────────────────────────────

function buildPrompt(tweets: Array<RawTweet & { topic: string }>, config: Config): string {
  const tweetList = tweets
    .map(
      (t, i) =>
        `[${i + 1}] @${t.author_username} (${t.likes} likes, ${t.retweets} RTs, ${t.views} views) [topic: ${t.topic}]\n${t.text}\nURL: ${t.url}`
    )
    .join('\n\n');

  return `Analyze these ${tweets.length} tweets and produce a digest.

Rules:
- Score each tweet 0-10 (banger score)
- Only include tweets scoring ${config.filters.min_banger_score}+ in the digest
- Max ${config.filters.max_digest_items} items in the digest
- Respond with ONLY valid JSON matching the schema in your SOUL.md
- No markdown, no explanation, just the JSON object

Tweets:
${tweetList}`;
}

// ── Extract first JSON object from messy stdout ─────────────────
// Hermes stdout contains banners, session_id, etc.
// Walk char-by-char to find the first balanced-brace JSON object.

function extractFirstJsonObject(text: string): unknown | null {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (escape) { escape = false; continue; }
    if (inString) {
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inString = false; }
      continue;
    }
    if (ch === '"') { inString = true; continue; }

    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        const candidate = text.slice(start, i + 1);
        try { return JSON.parse(candidate); } catch { start = -1; }
      }
    }
  }
  return null;
}

// ── Spawn Hermes CLI ────────────────────────────────────────────

export async function scoreWithHermes(
  tweets: Array<RawTweet & { topic: string }>,
  config: Config,
  env: Env
): Promise<Digest> {
  // SOUL.md lives in hermes/ — Hermes loads it automatically as the agent identity
  const prompt = buildPrompt(tweets, config);

  const bin = env.HERMES_BIN || config.hermes.bin;

  // Use Hermes CLI with project-local config via HERMES_HOME
  // This avoids touching the user's global ~/.hermes/config.yaml
  const hermesHome = resolve(process.cwd(), 'hermes');
  const args = ['chat', '-Q', '-q', prompt];

  console.log(`[hermes] Spawning to score ${tweets.length} tweets (HERMES_HOME=${hermesHome})...`);
  const start = Date.now();

  const result = await execa(bin, args, {
    timeout: config.hermes.timeout_ms,
    maxBuffer: 8 * 1024 * 1024,
    reject: false,
    stdin: 'ignore',
    env: {
      ...process.env,
      HERMES_HOME: hermesHome,
      OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
    },
  });

  const duration = Date.now() - start;
  console.log(`[hermes] Completed in ${(duration / 1000).toFixed(1)}s (exit: ${result.exitCode})`);

  if (result.exitCode !== 0) {
    throw new Error(
      `Hermes exited with code ${result.exitCode}\nstderr: ${result.stderr?.slice(0, 500)}`
    );
  }

  const json = extractFirstJsonObject(result.stdout);
  if (json === null) {
    throw new Error(
      `No valid JSON object found in Hermes stdout\nRaw: ${result.stdout.slice(0, 500)}`
    );
  }

  const parsed = digestSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `Hermes output failed validation: ${parsed.error.message}\nRaw: ${result.stdout.slice(0, 500)}`
    );
  }

  console.log(
    `[hermes] Digest: ${parsed.data.digest.length} items, ${parsed.data.skipped_count} skipped`
  );

  return parsed.data;
}
